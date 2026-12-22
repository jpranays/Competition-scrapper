import net from 'node:net';

/** A link other people can open: http(s) on a public host name. Telegram rejects buttons that are not. */
export function publicUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const host = url.hostname;
    if (!/^https?:$/.test(url.protocol) || !host.includes('.') || net.isIP(host) || /\.(local|localhost|internal|lan)$/i.test(host)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Link into the web app, or null while APP_URL is still a local address (the link would not open on a phone). */
export function appLink(appUrl: string, path: string): string | null {
  return publicUrl(`${appUrl.replace(/\/+$/, '')}${path}`);
}
