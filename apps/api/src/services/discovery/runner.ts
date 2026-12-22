import { eq, inArray, sql } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { discoveryJobs, discoverySources, searchKeywords } from '../../db/schema';
import { createAnnouncement } from '../ingest/pipeline';
import { getSettings } from '../settings';
import { ADAPTERS } from './adapters';
import { generateDynamicQueries, pickQueries } from './queries';
import { HostThrottle } from './robots';
import type { SourceRow } from './types';

const SOURCE_TIMEOUT_MS = 10 * 60_000;

/** Refresh source health for push/unconfigured sources (shown in the admin dashboard). */
export async function refreshSourceHealth(ctx: AppContext) {
  const sources = await ctx.db.select().from(discoverySources);
  for (const s of sources) {
    const adapter = ADAPTERS[s.type];
    if (!adapter) continue;
    const check = adapter.checkConfig(ctx, s as SourceRow);
    let health = s.health;
    if (!s.enabled) health = 'disabled';
    else if (!check.ok) health = 'not_configured';
    else if (adapter.mode === 'push') health = 'manual';
    else if (s.health === 'not_configured' || s.health === 'disabled' || s.health === 'manual') health = 'healthy';
    if (health !== s.health || (check.reason ?? null) !== s.healthDetail) {
      await ctx.db.update(discoverySources).set({ health, healthDetail: check.ok ? (adapter.mode === 'push' ? 'Receives items when users submit or forward them' : null) : check.reason }).where(eq(discoverySources.id, s.id));
    }
  }
}

export interface DiscoveryRunSummary {
  jobId: string;
  status: 'succeeded' | 'partial' | 'failed';
  candidates: number;
  newAnnouncements: number;
  errors: { source: string; message: string }[];
}

export async function runDiscovery(ctx: AppContext, trigger: 'schedule' | 'manual', sourceKeys?: string[]): Promise<DiscoveryRunSummary> {
  await refreshSourceHealth(ctx);
  const settings = await getSettings(ctx.db);
  const all = await ctx.db.select().from(discoverySources).where(sourceKeys?.length ? inArray(discoverySources.key, sourceKeys) : undefined);
  const runnable = all.filter((s) => s.enabled && ADAPTERS[s.type]?.mode === 'pull' && ADAPTERS[s.type]!.checkConfig(ctx, s as SourceRow).ok);

  const [job] = await ctx.db.insert(discoveryJobs).values({ trigger, sourceKeys: runnable.map((s) => s.key) }).returning({ id: discoveryJobs.id });
  const jobId = job!.id;
  const log: { at: string; level: 'info' | 'warn' | 'error'; message: string }[] = [];
  const errors: { source: string; message: string }[] = [];
  const push = (level: 'info' | 'warn' | 'error', message: string) => {
    log.push({ at: new Date().toISOString(), level, message: message.slice(0, 500) });
    ctx.logger[level]({ job: jobId }, message);
  };
  if (runnable.length === 0) push('warn', 'No configured pull sources. Add API keys or website/RSS URLs in the admin dashboard.');

  await generateDynamicQueries(ctx.db, settings).catch((err) => push('warn', `query generation failed: ${err.message}`));
  const queries = await pickQueries(ctx.db, settings.maxQueriesPerRun);
  const throttle = new HostThrottle(1500);
  let candidates = 0;
  let created = 0;
  const usedQueries = new Set<string>();

  // Sources run sequentially and independently: one failing source never stops the others.
  for (const source of runnable) {
    const adapter = ADAPTERS[source.type]!;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SOURCE_TIMEOUT_MS);
    const started = Date.now();
    try {
      const found = await adapter.discover!({
        app: ctx,
        source: source as SourceRow,
        queries: adapter.usesQueries ? queries : [],
        throttle,
        log: (level, m) => push(level, `[${source.key}] ${m}`),
        signal: controller.signal,
      });
      if (adapter.usesQueries) queries.forEach((q) => usedQueries.add(q.id));
      let fresh = 0;
      for (const c of found) {
        const res = await createAnnouncement(ctx, {
          platform: c.platform,
          url: c.url,
          title: c.title,
          text: c.text,
          mediaUrl: c.imageUrl ?? null,
          publishedAt: c.publishedAt ?? null,
          sourceId: source.id,
          discoveryJobId: jobId,
          submittedVia: 'discovery',
        });
        if (!res.duplicate) fresh++;
      }
      candidates += found.length;
      created += fresh;
      push('info', `[${source.key}] ${found.length} candidates, ${fresh} new, ${Date.now() - started} ms`);
      await ctx.db
        .update(discoverySources)
        .set({ health: 'healthy', lastRunAt: ctx.now(), lastSuccessAt: ctx.now(), lastError: null, consecutiveFailures: 0, totalCandidates: sql`${discoverySources.totalCandidates} + ${found.length}` })
        .where(eq(discoverySources.id, source.id));
    } catch (err) {
      const message = controller.signal.aborted ? 'timed out' : err instanceof Error ? err.message : String(err);
      errors.push({ source: source.key, message });
      push('error', `[${source.key}] failed: ${message}`);
      await ctx.db
        .update(discoverySources)
        .set({
          lastRunAt: ctx.now(),
          lastError: message.slice(0, 500),
          consecutiveFailures: sql`${discoverySources.consecutiveFailures} + 1`,
          health: sql`case when ${discoverySources.consecutiveFailures} + 1 >= 3 then 'failing' else 'degraded' end`,
        })
        .where(eq(discoverySources.id, source.id));
    } finally {
      clearTimeout(timer);
    }
  }

  if (usedQueries.size) await ctx.db.update(searchKeywords).set({ lastRunAt: ctx.now() }).where(inArray(searchKeywords.id, [...usedQueries]));

  const status = errors.length === 0 ? 'succeeded' : errors.length < runnable.length ? 'partial' : 'failed';
  await ctx.db
    .update(discoveryJobs)
    .set({ status, candidatesFound: candidates, newAnnouncements: created, queriesRun: usedQueries.size, errors, log: log.slice(-300), finishedAt: ctx.now() })
    .where(eq(discoveryJobs.id, jobId));
  return { jobId, status, candidates, newAnnouncements: created, errors };
}
