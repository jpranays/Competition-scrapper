import Parser from 'rss-parser';
import { z } from 'zod';
import { parseHtml } from '../../lib/html';
import { safeFetch } from '../../lib/safe-fetch';
import { isAllowedByRobots } from './robots';
import { isRelevantText, SEARCH_PROVIDERS } from './search-providers';
import type { DiscoveryAdapter, DiscoveryCandidate, DiscoveryRunContext } from './types';

const looksRelevant = isRelevantText;

async function getJson(ctx: DiscoveryRunContext, url: string, headers: Record<string, string> = {}): Promise<unknown> {
  await ctx.throttle.wait(url);
  const res = await safeFetch(url, { ...ctx.app.fetchOptions, headers, accept: ['application/json'] });
  return JSON.parse(res.body.toString('utf8'));
}

/* Web search ----------------------------------------------------------------------- */

/** Search providers only report their status here; `web-search.ts` decides which one runs each query. */
const searchAdapter = (p: (typeof SEARCH_PROVIDERS)[number]): DiscoveryAdapter => ({
  type: p.type,
  mode: 'pull',
  usesQueries: true,
  checkConfig: (app) => (app.env[p.envKey] ? { ok: true } : { ok: false, reason: `Set ${p.envKey} (${p.signup})` }),
});

/* YouTube Data API v3 ------------------------------------------------------------ */

const ytResponse = z.object({
  items: z
    .array(
      z.object({
        id: z.object({ videoId: z.string().optional() }),
        snippet: z.object({ title: z.string(), description: z.string().optional(), publishedAt: z.string().optional(), thumbnails: z.record(z.string(), z.object({ url: z.string() })).optional() }),
      }),
    )
    .default([]),
});

export const youtubeAdapter: DiscoveryAdapter = {
  type: 'youtube',
  mode: 'pull',
  usesQueries: true,
  checkConfig: (app) => (app.env.YOUTUBE_API_KEY ? { ok: true } : { ok: false, reason: 'Set YOUTUBE_API_KEY (Google Cloud → YouTube Data API v3)' }),
  async discover(ctx) {
    const out: DiscoveryCandidate[] = [];
    const after = new Date(ctx.app.now().getTime() - 30 * 86_400_000).toISOString();
    // search.list costs 100 quota units; the default quota is 10,000/day → cap queries per run.
    const maxQueries = Number(ctx.source.config.maxQueries ?? 4);
    for (const q of ctx.queries.slice(0, maxQueries)) {
      if (ctx.signal.aborted) break;
      const url = `https://www.googleapis.com/youtube/v3/search?${new URLSearchParams({ part: 'snippet', q: q.query, type: 'video', regionCode: 'IN', maxResults: '15', publishedAfter: after, safeSearch: 'strict', key: ctx.app.env.YOUTUBE_API_KEY! })}`;
      try {
        const data = ytResponse.parse(await getJson(ctx, url));
        for (const it of data.items) {
          if (!it.id.videoId || !looksRelevant(it.snippet.title, it.snippet.description)) continue;
          const thumbs = it.snippet.thumbnails ?? {};
          out.push({
            url: `https://www.youtube.com/watch?v=${it.id.videoId}`,
            title: it.snippet.title,
            text: it.snippet.description ?? null,
            platform: 'youtube',
            imageUrl: (thumbs.maxres ?? thumbs.high ?? thumbs.medium ?? thumbs.default)?.url ?? null,
            publishedAt: it.snippet.publishedAt ? new Date(it.snippet.publishedAt) : null,
          });
        }
        ctx.log('info', `youtube "${q.query}": ${data.items.length} videos`);
      } catch (err) {
        ctx.log('warn', `youtube "${q.query}" failed: ${(err as Error).message}`);
        if (/HTTP (400|403)/.test((err as Error).message)) throw err;
      }
    }
    return out;
  },
};

/* RSS / Atom feeds ---------------------------------------------------------------- */

const urlList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && /^https?:\/\//.test(x)) : []);

export const rssAdapter: DiscoveryAdapter = {
  type: 'rss',
  mode: 'pull',
  usesQueries: false,
  checkConfig: (_app, s) => (urlList(s.config.feeds).length ? { ok: true } : { ok: false, reason: 'Add feed URLs to config.feeds' }),
  async discover(ctx) {
    const parser = new Parser();
    const out: DiscoveryCandidate[] = [];
    for (const feed of urlList(ctx.source.config.feeds)) {
      if (ctx.signal.aborted) break;
      try {
        await ctx.throttle.wait(feed);
        const res = await safeFetch(feed, { ...ctx.app.fetchOptions, accept: ['application/rss+xml', 'application/atom+xml', 'application/xml', 'text/xml', 'text/*'] });
        const parsed = await parser.parseString(res.body.toString('utf8'));
        let n = 0;
        for (const item of parsed.items.slice(0, 50)) {
          const text = item.contentSnippet ?? item.content ?? item.summary ?? '';
          if (!looksRelevant(item.title, text)) continue;
          n++;
          out.push({ url: item.link ?? null, title: item.title ?? null, text: text.slice(0, 5000), platform: 'rss', publishedAt: item.isoDate ? new Date(item.isoDate) : null, imageUrl: item.enclosure?.url ?? null });
        }
        ctx.log('info', `rss ${feed}: ${parsed.items.length} items, ${n} relevant`);
      } catch (err) {
        ctx.log('warn', `rss ${feed} failed: ${(err as Error).message}`);
      }
    }
    return out;
  },
};

/* Public websites (academies, event listings, cultural organisations) ------------- */

const LINK_HINT = /(compet|contest|audition|talent|singing|vocal|gayan|spardha|स्पर्धा|प्रतियोगिता|ऑडिशन|event)/i;

export const websiteAdapter: DiscoveryAdapter = {
  type: 'website',
  mode: 'pull',
  usesQueries: false,
  checkConfig: (_app, s) => (urlList(s.config.urls).length ? { ok: true } : { ok: false, reason: 'Add page URLs to config.urls' }),
  async discover(ctx) {
    const out: DiscoveryCandidate[] = [];
    const maxLinks = Number(ctx.source.config.maxLinksPerPage ?? 10);
    for (const pageUrl of urlList(ctx.source.config.urls)) {
      if (ctx.signal.aborted) break;
      try {
        if (!(await isAllowedByRobots(ctx.app, pageUrl))) {
          ctx.log('warn', `robots.txt disallows ${pageUrl}`);
          continue;
        }
        await ctx.throttle.wait(pageUrl);
        const res = await safeFetch(pageUrl, { ...ctx.app.fetchOptions, accept: ['text/html', 'application/xhtml+xml'] });
        const page = parseHtml(res.body.toString('utf8'), res.url);
        // Listing pages with little prose are only used for their links.
        if (page.text.length > 300 && looksRelevant(page.title, page.text.slice(0, 5000))) {
          out.push({ url: res.url, title: page.title, text: page.text.slice(0, 15_000), platform: 'website', imageUrl: page.images[0] ?? null });
        }
        const origin = new URL(res.url).origin;
        const links: typeof page.links = [];
        for (const l of page.links) {
          if (links.length >= maxLinks) break;
          if (!l.href.startsWith(origin) || l.href === res.url || !LINK_HINT.test(`${l.text} ${l.href}`) || links.some((x) => x.href === l.href)) continue;
          if (await isAllowedByRobots(ctx.app, l.href)) links.push(l);
        }
        for (const l of links) out.push({ url: l.href, title: l.text || null, text: null, platform: 'website' });
        ctx.log('info', `website ${pageUrl}: ${links.length} candidate links`);
      } catch (err) {
        ctx.log('warn', `website ${pageUrl} failed: ${(err as Error).message}`);
      }
    }
    return out;
  },
};

/* Push sources — status only ------------------------------------------------------ */

export function channelIds(config: Record<string, unknown>): string[] {
  return Array.isArray(config.channelIds) ? config.channelIds.filter((x) => typeof x === 'string' || typeof x === 'number').map(String) : [];
}

export const telegramChannelAdapter: DiscoveryAdapter = {
  type: 'telegram_channel',
  mode: 'push',
  usesQueries: false,
  checkConfig: (app, s) =>
    !app.integrations.telegram
      ? { ok: false, reason: 'Set TELEGRAM_BOT_TOKEN; then add the bot as an admin of the public channels to monitor' }
      : channelIds(s.config).length === 0
        ? { ok: false, reason: 'Add the bot as admin of a public channel, then add its id (e.g. -100123…) to config.channelIds' }
        : { ok: true },
};

export const telegramBotAdapter: DiscoveryAdapter = {
  type: 'telegram_bot',
  mode: 'push',
  usesQueries: false,
  checkConfig: (app) => (app.integrations.telegram ? { ok: true } : { ok: false, reason: 'Set TELEGRAM_BOT_TOKEN and TELEGRAM_BOT_USERNAME' }),
};

export const manualAdapter = (type: 'manual_submission' | 'instagram_submission' | 'facebook_submission'): DiscoveryAdapter => ({
  type,
  mode: 'push',
  usesQueries: false,
  checkConfig: () => ({ ok: true }),
});

export const ADAPTERS: Record<string, DiscoveryAdapter> = Object.fromEntries(
  [
    ...SEARCH_PROVIDERS.map(searchAdapter),
    youtubeAdapter,
    rssAdapter,
    websiteAdapter,
    telegramChannelAdapter,
    telegramBotAdapter,
    manualAdapter('manual_submission'),
    manualAdapter('instagram_submission'),
    manualAdapter('facebook_submission'),
  ].map((a) => [a.type, a]),
);
