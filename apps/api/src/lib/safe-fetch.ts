import dns from 'node:dns';
import net from 'node:net';
import ipaddr from 'ipaddr.js';
import { Agent, fetch as undiciFetch, type Dispatcher } from 'undici';

/**
 * SSRF-hardened HTTP client for fetching untrusted URLs (discovery & user submissions).
 *  - http/https only, default ports only unless explicitly allowed
 *  - DNS is resolved inside the socket connect and every resolved address is checked,
 *    so DNS-rebinding cannot reach private/loopback/link-local/metadata addresses
 *  - redirects are followed manually (max 5) and each hop is re-validated
 *  - response size and time are capped; only allowed content types are read
 */

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeUrlError';
  }
}
export class FetchFailedError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'FetchFailedError';
  }
}

const BLOCKED_HOSTNAMES = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|metadata\.google\.internal)$/i;

export function isPublicAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  let addr = ipaddr.parse(address);
  if (addr.kind() === 'ipv6' && (addr as ipaddr.IPv6).isIPv4MappedAddress()) addr = (addr as ipaddr.IPv6).toIPv4Address();
  return addr.range() === 'unicast';
}

export function assertSafeUrl(raw: string, opts: { allowPrivate?: boolean } = {}): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError('Invalid URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new UnsafeUrlError('Only http and https URLs are allowed');
  if (url.username || url.password) throw new UnsafeUrlError('URLs with credentials are not allowed');
  if (url.port && !['80', '443', '8080', '8443'].includes(url.port) && !opts.allowPrivate) throw new UnsafeUrlError('Non-standard port not allowed');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!opts.allowPrivate) {
    if (BLOCKED_HOSTNAMES.test(host)) throw new UnsafeUrlError('Host not allowed');
    if (net.isIP(host) && !isPublicAddress(host)) throw new UnsafeUrlError('Private or reserved address not allowed');
  }
  return url;
}

function makeAgent(allowPrivate: boolean, timeoutMs: number): Agent {
  return new Agent({
    connect: {
      timeout: timeoutMs,
      lookup(hostname, options, callback) {
        dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
          if (err) return callback(err, '', 0);
          const list = (Array.isArray(addresses) ? addresses : [addresses]) as dns.LookupAddress[];
          const unsafe = list.find((a) => !allowPrivate && !isPublicAddress(a.address));
          if (unsafe || list.length === 0) return callback(new UnsafeUrlError(`Resolved to a non-public address`), '', 0);
          if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
          return callback(null, list[0]!.address, list[0]!.family);
        });
      },
    },
    headersTimeout: timeoutMs,
    bodyTimeout: timeoutMs,
    maxRedirections: 0,
  } as Agent.Options);
}

export interface SafeFetchOptions {
  userAgent: string;
  timeoutMs: number;
  maxBytes: number;
  allowPrivate?: boolean;
  accept?: string[];
  headers?: Record<string, string>;
  /** Send a JSON POST instead of a GET. Redirects are refused so credentials never reach another host. */
  json?: unknown;
}

export interface SafeFetchResult {
  url: string;
  status: number;
  contentType: string;
  body: Buffer;
}

const agents = new Map<string, Dispatcher>();
function agentFor(allowPrivate: boolean, timeoutMs: number) {
  const key = `${allowPrivate}:${timeoutMs}`;
  let a = agents.get(key);
  if (!a) agents.set(key, (a = makeAgent(allowPrivate, timeoutMs)));
  return a;
}

/** Where a redirect link leads, without opening the destination. Returns the link itself if it does not redirect. */
export async function resolveRedirect(rawUrl: string, opts: Pick<SafeFetchOptions, 'userAgent' | 'timeoutMs' | 'allowPrivate'>): Promise<string> {
  try {
    const url = assertSafeUrl(rawUrl, opts);
    const res = await undiciFetch(url, {
      dispatcher: agentFor(!!opts.allowPrivate, opts.timeoutMs),
      redirect: 'manual',
      signal: AbortSignal.timeout(opts.timeoutMs),
      headers: { 'user-agent': opts.userAgent },
    });
    const location = res.headers.get('location');
    await res.body?.cancel();
    return location ? assertSafeUrl(new URL(location, url).toString(), opts).toString() : rawUrl;
  } catch {
    return rawUrl;
  }
}

export async function safeFetch(rawUrl: string, opts: SafeFetchOptions): Promise<SafeFetchResult> {
  let url = assertSafeUrl(rawUrl, opts);
  const dispatcher = agentFor(!!opts.allowPrivate, opts.timeoutMs);
  for (let hop = 0; hop <= 5; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
    try {
      const res = await undiciFetch(url, {
        dispatcher,
        ...(opts.json !== undefined ? { method: 'POST', body: JSON.stringify(opts.json) } : {}),
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'user-agent': opts.userAgent, accept: (opts.accept ?? ['text/html', '*/*;q=0.5']).join(', '), 'accept-language': 'en-IN,en;q=0.9,hi;q=0.8,mr;q=0.7', ...(opts.json !== undefined ? { 'content-type': 'application/json' } : {}), ...opts.headers },
      });
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const loc = res.headers.get('location');
        await res.body?.cancel();
        if (opts.json !== undefined) throw new FetchFailedError('Unexpected redirect', res.status);
        if (!loc) throw new FetchFailedError('Redirect without location', res.status);
        url = assertSafeUrl(new URL(loc, url).toString(), opts);
        continue;
      }
      if (!res.ok) {
        await res.body?.cancel();
        throw new FetchFailedError(`HTTP ${res.status}`, res.status);
      }
      const contentType = (res.headers.get('content-type') ?? 'application/octet-stream').split(';')[0]!.trim().toLowerCase();
      if (opts.accept && !opts.accept.some((a) => a.endsWith('/*') ? contentType.startsWith(a.slice(0, -1)) : a.split(';')[0] === contentType)) {
        await res.body?.cancel();
        throw new FetchFailedError(`Unsupported content type ${contentType}`, res.status);
      }
      const declared = Number(res.headers.get('content-length') ?? 0);
      if (declared > opts.maxBytes) {
        await res.body?.cancel();
        throw new FetchFailedError('Response too large', res.status);
      }
      const chunks: Buffer[] = [];
      let total = 0;
      if (res.body) {
        for await (const chunk of res.body) {
          total += chunk.length;
          if (total > opts.maxBytes) {
            controller.abort();
            throw new FetchFailedError('Response too large', res.status);
          }
          chunks.push(Buffer.from(chunk));
        }
      }
      return { url: url.toString(), status: res.status, contentType, body: Buffer.concat(chunks) };
    } catch (err) {
      if (err instanceof UnsafeUrlError || err instanceof FetchFailedError) throw err;
      const cause = (err as { cause?: unknown }).cause;
      if (cause instanceof UnsafeUrlError) throw cause;
      if (controller.signal.aborted) throw new FetchFailedError('Request timed out');
      throw new FetchFailedError(err instanceof Error ? err.message : String(err));
    } finally {
      clearTimeout(timer);
    }
  }
  throw new FetchFailedError('Too many redirects');
}
