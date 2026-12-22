import robotsParser from 'robots-parser';
import type { AppContext } from '../../context';
import { safeFetch } from '../../lib/safe-fetch';

type Robots = ReturnType<typeof robotsParser>;
const cache = new Map<string, { robots: Robots | null; at: number }>();
const TTL = 24 * 3600 * 1000;

/** Respect robots.txt for automated discovery. Unreachable robots.txt ⇒ allowed (standard behaviour). */
export async function isAllowedByRobots(ctx: AppContext, url: string): Promise<boolean> {
  let origin: string;
  try {
    origin = new URL(url).origin;
  } catch {
    return false;
  }
  let entry = cache.get(origin);
  if (!entry || Date.now() - entry.at > TTL) {
    let robots: Robots | null = null;
    try {
      const res = await safeFetch(`${origin}/robots.txt`, { ...ctx.fetchOptions, maxBytes: 512 * 1024, timeoutMs: 8000, accept: ['text/plain', 'text/*', '*/*'] });
      robots = robotsParser(`${origin}/robots.txt`, res.body.toString('utf8'));
    } catch {
      robots = null;
    }
    entry = { robots, at: Date.now() };
    cache.set(origin, entry);
  }
  if (!entry.robots) return true;
  return entry.robots.isAllowed(url, ctx.env.DISCOVERY_USER_AGENT.split('/')[0]) !== false;
}

/** Minimum delay between requests to the same host (politeness / rate limits). */
export class HostThrottle {
  private readonly last = new Map<string, number>();
  constructor(private readonly minIntervalMs = 2000) {}
  async wait(url: string) {
    let host = '';
    try {
      host = new URL(url).hostname;
    } catch {
      return;
    }
    const prev = this.last.get(host) ?? 0;
    const delay = prev + this.minIntervalMs - Date.now();
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
    this.last.set(host, Date.now());
  }
}
