import type { DiscoverySourceType } from '@surtaal/shared';
import { z } from 'zod';
import type { AppContext } from '../../context';
import { safeFetch } from '../../lib/safe-fetch';
import { singingRelevance } from '../extraction/heuristic';

export interface SearchQuery {
  id: string;
  query: string;
  language: string;
  region?: string | null;
}

export interface SearchResult {
  url: string;
  title: string | null;
  text: string | null;
  imageUrl?: string | null;
  publishedAt?: Date | null;
}

export interface SearchProvider {
  type: DiscoverySourceType;
  envKey: 'BRAVE_SEARCH_API_KEY' | 'SERPAPI_API_KEY' | 'SERPER_API_KEY' | 'TAVILY_API_KEY' | 'EXA_API_KEY';
  signup: string;
  host: string;
  /** Free allowance. `once` allowances never renew, so they are spread over `days`. */
  budget: { amount: number; unit: 'searches' | 'usd'; typicalCost: number; period: 'month' } | { amount: number; unit: 'searches' | 'usd'; typicalCost: number; period: 'once'; days: number };
  /** Google finds small local and regional-language pages best; the others are better used on broad English searches. */
  index: 'google' | 'web' | 'semantic';
  search(app: AppContext, q: SearchQuery): Promise<{ results: SearchResult[]; cost: number }>;
}

export const isRelevantText = (...parts: (string | null | undefined)[]) => singingRelevance(parts.filter(Boolean).join('\n')) >= 0.35;

const optional = z.string().nullish();
const date = (v: string | null | undefined) => {
  const d = v ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

async function requestJson(app: AppContext, url: string, headers: Record<string, string>, json?: unknown): Promise<unknown> {
  const res = await safeFetch(url, { ...app.fetchOptions, headers, json, accept: ['application/json'] });
  return JSON.parse(res.body.toString('utf8'));
}

const googleItem = z.object({ title: optional, link: z.string(), snippet: optional, thumbnail: optional, imageUrl: optional });
const fromGoogle = (r: z.infer<typeof googleItem>): SearchResult => ({ url: r.link, title: r.title ?? null, text: r.snippet ?? null, imageUrl: r.thumbnail ?? r.imageUrl ?? null });

const serper: SearchProvider = {
  type: 'serper',
  envKey: 'SERPER_API_KEY',
  signup: 'serper.dev',
  host: 'google.serper.dev',
  budget: { amount: 2500, unit: 'searches', typicalCost: 1, period: 'once', days: 150 },
  index: 'google',
  async search(app, q) {
    const raw = await requestJson(app, 'https://google.serper.dev/search', { 'X-API-KEY': app.env.SERPER_API_KEY! }, { q: q.query, gl: 'in', hl: q.language, tbs: 'qdr:m', num: 10 });
    const data = z.object({ organic: z.array(googleItem).default([]), credits: z.number().optional() }).parse(raw);
    return { results: data.organic.map(fromGoogle), cost: data.credits ?? 1 };
  },
};

const serpApi: SearchProvider = {
  type: 'serpapi',
  envKey: 'SERPAPI_API_KEY',
  signup: 'serpapi.com',
  host: 'serpapi.com',
  budget: { amount: 250, unit: 'searches', typicalCost: 1, period: 'month' },
  index: 'google',
  async search(app, q) {
    const params = new URLSearchParams({ engine: 'google', q: q.query, gl: 'in', hl: q.language, tbs: 'qdr:m', num: '20', api_key: app.env.SERPAPI_API_KEY! });
    const data = z.object({ organic_results: z.array(googleItem).default([]) }).parse(await requestJson(app, `https://serpapi.com/search.json?${params}`, {}));
    return { results: data.organic_results.map(fromGoogle), cost: 1 };
  },
};

const tavily: SearchProvider = {
  type: 'tavily',
  envKey: 'TAVILY_API_KEY',
  signup: 'app.tavily.com',
  host: 'api.tavily.com',
  budget: { amount: 1000, unit: 'searches', typicalCost: 1, period: 'month' },
  index: 'web',
  async search(app, q) {
    const raw = await requestJson(
      app,
      'https://api.tavily.com/search',
      { Authorization: `Bearer ${app.env.TAVILY_API_KEY!}` },
      // "basic" costs 1 credit; "advanced" costs 2.
      { query: q.query, search_depth: 'basic', topic: 'general', country: 'india', time_range: 'month', max_results: 20 },
    );
    const data = z.object({ results: z.array(z.object({ title: optional, url: z.string(), content: optional, published_date: optional })).default([]) }).parse(raw);
    return { results: data.results.map((r) => ({ url: r.url, title: r.title ?? null, text: r.content ?? null, publishedAt: date(r.published_date) })), cost: 1 };
  },
};

const exa: SearchProvider = {
  type: 'exa',
  envKey: 'EXA_API_KEY',
  signup: 'dashboard.exa.ai',
  host: 'api.exa.ai',
  budget: { amount: 10, unit: 'usd', typicalCost: 0.01, period: 'month' },
  index: 'semantic',
  async search(app, q) {
    const since = new Date(app.now().getTime() - 60 * 86_400_000).toISOString();
    const raw = await requestJson(
      app,
      'https://api.exa.ai/search',
      { 'x-api-key': app.env.EXA_API_KEY! },
      { query: q.query, type: 'auto', numResults: 10, userLocation: 'IN', startPublishedDate: since, contents: { text: { maxCharacters: 1500 } } },
    );
    const data = z
      .object({
        results: z.array(z.object({ title: optional, url: z.string(), text: optional, image: optional, publishedDate: optional })).default([]),
        costDollars: z.object({ total: z.number() }).optional(),
      })
      .parse(raw);
    return {
      results: data.results.map((r) => ({ url: r.url, title: r.title ?? null, text: r.text ?? null, imageUrl: r.image ?? null, publishedAt: date(r.publishedDate) })),
      cost: data.costDollars?.total ?? 0.01,
    };
  },
};

const brave: SearchProvider = {
  type: 'brave_search',
  envKey: 'BRAVE_SEARCH_API_KEY',
  signup: 'api-dashboard.search.brave.com',
  host: 'api.search.brave.com',
  budget: { amount: 1000, unit: 'searches', typicalCost: 1, period: 'month' },
  index: 'web',
  async search(app, q) {
    const params = new URLSearchParams({ q: q.query, country: 'IN', count: '20', freshness: 'pm', safesearch: 'strict' });
    const raw = await requestJson(app, `https://api.search.brave.com/res/v1/web/search?${params}`, { 'X-Subscription-Token': app.env.BRAVE_SEARCH_API_KEY! });
    const item = z.object({ title: optional, url: z.string(), description: optional, thumbnail: z.object({ src: optional }).nullish() });
    const data = z.object({ web: z.object({ results: z.array(item).default([]) }).nullish() }).parse(raw);
    return { results: (data.web?.results ?? []).map((r) => ({ url: r.url, title: r.title ?? null, text: r.description ?? null, imageUrl: r.thumbnail?.src ?? null })), cost: 1 };
  },
};

export const SEARCH_PROVIDERS: SearchProvider[] = [serper, serpApi, tavily, exa, brave];
export const searchProvider = (type: string) => SEARCH_PROVIDERS.find((p) => p.type === type);
