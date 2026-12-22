import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import type { AppContext } from '../../context';
import type { Db } from '../../db/client';
import { searchKeywords, searchUsage } from '../../db/schema';
import { FetchFailedError, resolveRedirect } from '../../lib/safe-fetch';
import { platformForUrl } from '../ingest/pipeline';
import type { HostThrottle } from './robots';
import { isRelevantText, searchProvider, type SearchProvider, type SearchQuery } from './search-providers';
import type { DiscoveryCandidate, SourceRow } from './types';

const DAY = 86_400_000;
export const GOOGLE_REDIRECT = /^https:\/\/www\.google\.[a-z.]+\/(goto|url)\?/;
/** Keep a little of every allowance unspent, for searches made outside this app. */
const SAFETY = 0.95;

export interface ProviderBudget {
  limit: number;
  used: number;
  unit: 'searches' | 'usd';
  period: 'month' | 'once';
  /** Searches still allowed today so that the allowance lasts for the whole period. */
  searchesLeftToday: number;
  allowanceToday: number;
}

/** Pure pacing rule: spread what was left at the start of today evenly over the days that remain. */
export function paceBudget(p: SearchProvider, used: number, usedToday: number, now: Date, firstUse: Date | null): ProviderBudget {
  const b = p.budget;
  let daysLeft: number;
  if (b.period === 'month') {
    const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
    daysLeft = daysInMonth - now.getUTCDate() + 1;
  } else {
    const elapsed = firstUse ? Math.floor((now.getTime() - firstUse.getTime()) / DAY) : 0;
    daysLeft = Math.max(1, b.days - elapsed);
  }
  const leftAtDayStart = Math.max(0, b.amount * SAFETY - (used - usedToday));
  // Rounded down so a budget is never overspent, but a small remainder can still be used up.
  const spendToday = Math.max(leftAtDayStart / daysLeft, Math.min(leftAtDayStart, b.typicalCost));
  const allowanceToday = Math.floor(spendToday / b.typicalCost + 1e-9);
  const searchesLeftToday = Math.max(0, Math.floor((spendToday - usedToday) / b.typicalCost + 1e-9));
  return { limit: b.amount, used, unit: b.unit, period: b.period, allowanceToday, searchesLeftToday };
}

export async function providerBudget(db: Db, p: SearchProvider, now: Date): Promise<ProviderBudget> {
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [row] = await db
    .select({
      used: sql<number>`coalesce(sum(${searchUsage.cost}), 0)::float8`,
      today: sql<number>`coalesce(sum(${searchUsage.cost}) filter (where ${gte(searchUsage.createdAt, dayStart)}), 0)::float8`,
      first: sql<string | null>`min(${searchUsage.createdAt})`,
    })
    .from(searchUsage)
    .where(and(eq(searchUsage.provider, p.type), p.budget.period === 'month' ? gte(searchUsage.createdAt, monthStart) : undefined));
  return paceBudget(p, row!.used, row!.today, now, row!.first ? new Date(row!.first) : null);
}

export interface RankInput {
  provider: SearchProvider;
  budget: ProviderBudget;
  /** Average relevant results per search recently. */
  yield: number;
  usedLastForQuery: boolean;
}

/**
 * Best provider first. Combines fit (Google for local and Indian-language searches), how useful the provider
 * has recently been, how much allowance is left, and rotation so a query sees a different index next time.
 */
export function rankProviders(q: Pick<SearchQuery, 'language' | 'region'>, inputs: RankInput[]): SearchProvider[] {
  const wantsGoogle = q.language !== 'en' || q.region === 'pune' || q.region === 'mumbai';
  const score = (i: RankInput) => {
    const fit = wantsGoogle ? (i.provider.index === 'google' ? 1.5 : 0) : i.provider.index === 'google' ? 0 : 0.5;
    const useful = Math.min(i.yield / 5, 1);
    const headroom = i.budget.allowanceToday ? i.budget.searchesLeftToday / i.budget.allowanceToday : 0;
    return fit + useful + headroom * 0.5 - (i.usedLastForQuery ? 1 : 0);
  };
  return inputs
    .filter((i) => i.budget.searchesLeftToday > 0)
    .sort((a, b) => score(b) - score(a))
    .map((i) => i.provider);
}

/** Key rejected or allowance used up: retrying this provider in the same run is pointless. */
const isBlocked = (err: unknown) => err instanceof FetchFailedError && [401, 402, 403, 429, 432, 433].includes(err.status ?? 0);

function explain(p: SearchProvider, err: unknown): string {
  const status = err instanceof FetchFailedError ? err.status : undefined;
  if (status === 401 || status === 403) return `The API key was rejected (HTTP ${status}). Check ${p.envKey}`;
  if (status === 402 || status === 432 || status === 433) return `The allowance is used up (HTTP ${status})`;
  if (status === 429) return 'Too many searches or the allowance is used up (HTTP 429)';
  return err instanceof Error ? err.message : String(err);
}

export interface ProviderOutcome {
  source: SourceRow;
  found: DiscoveryCandidate[];
  searches: number;
  error: string | null;
}

/**
 * Run each query on one provider, falling back to the next when it fails.
 * Queries that no provider has allowance for are left untouched, so they go first in the next run.
 */
export async function runWebSearch(opts: {
  app: AppContext;
  sources: SourceRow[];
  queries: SearchQuery[];
  throttle: HostThrottle;
  log: (level: 'info' | 'warn' | 'error', message: string) => void;
  signal: AbortSignal;
}): Promise<{ outcomes: ProviderOutcome[]; ranQueryIds: string[] }> {
  const { app, log } = opts;
  const now = app.now();
  const since = new Date(now.getTime() - 60 * DAY);
  const states = [];
  for (const source of opts.sources) {
    const provider = searchProvider(source.type)!;
    const [recent] = await app.db
      .select({ searches: sql<number>`count(*)::int`, relevant: sql<number>`coalesce(sum(${searchUsage.relevant}), 0)::int` })
      .from(searchUsage)
      .where(and(eq(searchUsage.provider, provider.type), eq(searchUsage.ok, true), gte(searchUsage.createdAt, since)));
    // Starts from a neutral 2.5 relevant results per search, so new providers get a fair trial.
    const usefulness = (recent!.relevant + 2.5 * 5) / (recent!.searches + 5);
    states.push({ provider, budget: await providerBudget(app.db, provider, now), yield: usefulness, blocked: false, failures: 0, outcome: { source, found: [], searches: 0, error: null } as ProviderOutcome });
  }

  const lastProvider = new Map<string, string>();
  if (opts.queries.length) {
    const rows = await app.db
      .selectDistinctOn([searchUsage.keywordId], { keywordId: searchUsage.keywordId, provider: searchUsage.provider })
      .from(searchUsage)
      .where(and(eq(searchUsage.ok, true), inArray(searchUsage.keywordId, opts.queries.map((q) => q.id))))
      .orderBy(searchUsage.keywordId, desc(searchUsage.createdAt));
    for (const r of rows) lastProvider.set(r.keywordId!, r.provider);
  }

  const seen = new Set<string>();
  const ranQueryIds: string[] = [];
  let skipped = 0;
  for (const q of opts.queries) {
    if (opts.signal.aborted) break;
    const order = rankProviders(q, states.filter((s) => !s.blocked).map((s) => ({ ...s, usedLastForQuery: lastProvider.get(q.id) === s.provider.type })));
    if (!order.length) {
      skipped++;
      continue;
    }
    for (const provider of order) {
      if (opts.signal.aborted) break;
      const state = states.find((s) => s.provider === provider)!;
      const key = state.outcome.source.key;
      try {
        await opts.throttle.wait(`https://${provider.host}`);
        const { results, cost } = await provider.search(app, q);
        const relevant = results.filter((r) => isRelevantText(r.title, r.text));
        await app.db.insert(searchUsage).values({ provider: provider.type, keywordId: q.id, ok: true, cost, results: results.length, relevant: relevant.length, createdAt: now });
        await app.db
          .update(searchKeywords)
          .set({ lastResultCount: results.length, totalRelevant: sql`${searchKeywords.totalRelevant} + ${relevant.length}` })
          .where(eq(searchKeywords.id, q.id));
        state.budget.used += cost;
        state.budget.searchesLeftToday--;
        state.outcome.searches++;
        state.failures = 0;
        ranQueryIds.push(q.id);
        log('info', `[${key}] "${q.query}": ${results.length} results, ${relevant.length} relevant`);
        for (const r of relevant) {
          // Google sometimes returns its own temporary redirect instead of the page address.
          if (GOOGLE_REDIRECT.test(r.url)) r.url = await resolveRedirect(r.url, app.fetchOptions);
          if (seen.has(r.url)) continue;
          seen.add(r.url);
          const platform = platformForUrl(r.url);
          state.outcome.found.push({ url: r.url, title: r.title, text: r.text, platform: !platform || platform === 'website' ? 'web_search' : platform, imageUrl: r.imageUrl ?? null, publishedAt: r.publishedAt ?? null });
        }
        break;
      } catch (err) {
        const message = explain(provider, err);
        log('warn', `[${key}] "${q.query}" failed: ${message}`);
        await app.db.insert(searchUsage).values({ provider: provider.type, keywordId: q.id, ok: false, createdAt: now });
        state.failures++;
        // Stop using a provider that is blocked or keeps failing; the others take over its searches.
        if (isBlocked(err) || state.failures >= 2) {
          state.blocked = true;
          state.outcome.error = message;
        }
      }
    }
  }
  if (skipped) log('info', `${skipped} searches held back to protect the free allowances; they run first next time`);
  return { outcomes: states.map((s) => s.outcome), ranQueryIds };
}
