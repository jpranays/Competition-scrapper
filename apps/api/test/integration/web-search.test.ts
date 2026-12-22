import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { discoverySources, searchKeywords, searchUsage } from '../../src/db/schema';
import { FetchFailedError } from '../../src/lib/safe-fetch';
import { runDiscovery } from '../../src/services/discovery/runner';
import { SEARCH_PROVIDERS, searchProvider, type SearchQuery } from '../../src/services/discovery/search-providers';
import { paceBudget, rankProviders } from '../../src/services/discovery/web-search';
import { HostThrottle } from '../../src/services/discovery/robots';
import { createTestEnv, NOW, type TestEnv } from '../helpers';

const p = (type: string) => searchProvider(type)!;
const input = (type: string, o: Partial<{ left: number; yield: number; last: boolean }> = {}) => ({
  provider: p(type),
  budget: { ...paceBudget(p(type), 0, 0, NOW, null), searchesLeftToday: o.left ?? 10, allowanceToday: 10 },
  yield: o.yield ?? 2.5,
  usedLastForQuery: o.last ?? false,
});

describe('search budgets', () => {
  it('never lets a full month of maximum use exceed the free allowance', () => {
    for (const provider of SEARCH_PROVIDERS.filter((x) => x.budget.period === 'month')) {
      let used = 0;
      for (let d = 1; d <= 31; d++) {
        const b = paceBudget(provider, used, 0, new Date(Date.UTC(2027, 0, d, 5)), null);
        used += b.searchesLeftToday * provider.budget.typicalCost;
      }
      expect(used).toBeLessThanOrEqual(provider.budget.amount);
      expect(used).toBeGreaterThan(provider.budget.amount * 0.85);
    }
  });
  it('spreads a one-time allowance and stops when it is spent', () => {
    expect(paceBudget(p('serper'), 0, 0, NOW, null).searchesLeftToday).toBe(15);
    expect(paceBudget(p('serper'), 15, 15, NOW, NOW).searchesLeftToday).toBe(0);
    expect(paceBudget(p('serper'), 2500, 0, NOW, NOW).searchesLeftToday).toBe(0);
  });
});

describe('provider choice', () => {
  const all = () => [input('serper'), input('serpapi'), input('tavily'), input('exa')];
  it('sends Indian-language and local searches to Google', () => {
    expect(rankProviders({ language: 'mr', region: 'pune' }, all())[0]!.index).toBe('google');
    expect(rankProviders({ language: 'en', region: 'mumbai' }, all())[0]!.index).toBe('google');
  });
  it('saves Google searches on broad English queries', () => {
    expect(rankProviders({ language: 'en', region: null }, all())[0]!.index).not.toBe('google');
  });
  it('rotates, prefers useful providers and skips spent ones', () => {
    const q = { language: 'en', region: null };
    expect(rankProviders(q, [input('tavily', { last: true }), input('exa')])[0]!.type).toBe('exa');
    expect(rankProviders(q, [input('tavily', { yield: 5 }), input('exa', { yield: 0.5 })])[0]!.type).toBe('tavily');
    expect(rankProviders(q, [input('tavily', { left: 0 }), input('exa')]).map((x) => x.type)).toEqual(['exa']);
  });
});

describe('web search run', () => {
  let t: TestEnv;
  beforeAll(async () => {
    t = await createTestEnv({ envOverrides: { SERPER_API_KEY: 'k1', SERPAPI_API_KEY: 'k2', TAVILY_API_KEY: 'k3', EXA_API_KEY: 'k4' } });
    vi.spyOn(HostThrottle.prototype, 'wait').mockResolvedValue();
  });
  beforeEach(async () => {
    await t.ctx.db.delete(searchUsage);
    await t.ctx.db.update(searchKeywords).set({ lastRunAt: null });
  });
  const spies: { mockRestore: () => void }[] = [];
  afterEach(() => spies.splice(0).forEach((s) => s.mockRestore()));
  afterAll(async () => {
    vi.restoreAllMocks();
    await t.close();
  });
  const keys = ['serper', 'serpapi', 'tavily', 'exa'];
  const mockAll = (impl: (type: string, q: SearchQuery) => Promise<{ results: []; cost: number }>) => keys.map((k) => {
    const s = vi.spyOn(p(k), 'search').mockImplementation((_a, q) => impl(k, q));
    spies.push(s);
    return s;
  });

  it('runs each query once across all providers', async () => {
    const seen: string[] = [];
    const used = new Set<string>();
    mockAll(async (type, q) => {
      seen.push(q.id);
      used.add(type);
      return { results: [], cost: p(type).budget.typicalCost };
    });
    const r = await runDiscovery(t.ctx, 'manual', keys);
    expect(r.errors).toEqual([]);
    expect(seen).toHaveLength(12);
    expect(new Set(seen).size).toBe(12);
    expect(used.size).toBeGreaterThanOrEqual(3);
  });

  it('falls back when a key is rejected and reports the problem', async () => {
    mockAll(async (type) => {
      if (type === 'tavily') throw new FetchFailedError('HTTP 401', 401);
      return { results: [], cost: p(type).budget.typicalCost };
    });
    const r = await runDiscovery(t.ctx, 'manual', keys);
    expect(r.status).toBe('partial');
    expect(r.errors).toEqual([{ source: 'tavily', message: expect.stringContaining('TAVILY_API_KEY') }]);
    const rows = await t.ctx.db.select().from(searchUsage);
    expect(rows.filter((x) => x.ok)).toHaveLength(12);
    expect(rows.filter((x) => !x.ok)).toHaveLength(1); // not retried within the run
  });

  it('holds queries back when no allowance is left', async () => {
    const search = mockAll(async () => ({ results: [], cost: 1 }));
    await t.ctx.db.insert(searchUsage).values(keys.map((k) => ({ provider: p(k).type, ok: true, cost: 5000, createdAt: NOW })));
    const r = await runDiscovery(t.ctx, 'manual', keys);
    expect(search.every((s) => (s as unknown as { mock: { calls: unknown[] } }).mock.calls.length === 0)).toBe(true);
    expect(r.errors).toEqual([]);
    expect(await t.ctx.db.query.searchKeywords.findMany({ where: (k, { isNotNull }) => isNotNull(k.lastRunAt) })).toHaveLength(0);
    const src = await t.ctx.db.query.discoverySources.findFirst({ where: eq(discoverySources.key, 'exa') });
    expect(src!.enabled).toBe(true);
  });
});
