import { Router } from 'express';
import { and, desc, eq, gte, ilike, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  ANNOUNCEMENT_STATUSES,
  COMPETITION_STATUSES,
  competitionInputSchema,
  DISCOVERY_SOURCE_TYPES,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_STATUSES,
  settingsSchema,
} from '@surtaal/shared';
import type { AppContext } from '../../context';
import {
  adminReviews,
  aiExtractionLogs,
  competitionRegistrations,
  competitionSources,
  competitions,
  discoveryJobs,
  discoverySources,
  notifications,
  organizers,
  searchKeywords,
  sourceAnnouncements,
  users,
} from '../../db/schema';
import { applyDiscoverySchedule } from '../../jobs/handlers';
import { adminCreateCompetition, adminUpdateCompetition, listReviews, mergeCompetitions, resolveReview, setCompetitionStatus } from '../../services/admin';
import { assetUrl } from '../../services/assets';
import { destroyUserSessions } from '../../services/auth/sessions';
import { loadCompetitionInput } from '../../services/competitions/write';
import { ADAPTERS } from '../../services/discovery/adapters';
import { SEARCH_PROVIDERS } from '../../services/discovery/search-providers';
import { providerBudget } from '../../services/discovery/web-search';
import { refreshSourceHealth } from '../../services/discovery/runner';
import { getSettings, updateSettings } from '../../services/settings';
import { HttpError, parse, requireAdmin, uuidParam } from '../middleware';

const page = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(30) });

export function adminRoutes(ctx: AppContext) {
  const r = Router();
  r.use(requireAdmin);

  r.get('/overview', async (_req, res) => {
    const since = new Date(Date.now() - 24 * 3600_000);
    const [counts] = (
      await ctx.db.execute<Record<string, number>>(sql`
      select
        (select count(*)::int from ${adminReviews} where status = 'open') as "openReviews",
        (select count(*)::int from ${sourceAnnouncements} where status in ('pending','processing')) as "pendingAnnouncements",
        (select count(*)::int from ${sourceAnnouncements} where status = 'failed' and discovered_at >= ${since.toISOString()}::timestamptz) as "failedAnnouncements24h",
        (select count(*)::int from ${discoverySources} where health in ('failing','degraded')) as "unhealthySources",
        (select count(*)::int from ${notifications} where status = 'failed' and created_at >= ${since.toISOString()}::timestamptz) as "failedNotifications24h",
        (select count(*)::int from ${notifications} where status = 'sent' and channel <> 'in_app' and sent_at >= ${since.toISOString()}::timestamptz) as "sentNotifications24h",
        (select count(*)::int from ${competitions} where status in ('discovered','verified')) as "activeCompetitions",
        (select count(*)::int from ${competitions} where verification_status <> 'verified' and status in ('discovered','under_review')) as "unverified",
        (select count(*)::int from ${users}) as "users"`)
    ).rows;
    const lastJob = await ctx.db.query.discoveryJobs.findFirst({ orderBy: desc(discoveryJobs.startedAt) });
    res.json({ counts, integrations: ctx.integrations, queues: await ctx.queue.stats().catch(() => []), lastDiscovery: lastJob ?? null });
  });

  /* Reviews */
  r.get('/reviews', async (req, res) => {
    const status = z.enum(['open', 'resolved', 'dismissed']).default('open').parse(req.query.status);
    res.json(await listReviews(ctx, status));
  });
  r.post('/reviews/:id/resolve', async (req, res) => {
    const { action } = parse(z.object({ action: z.enum(['approve', 'reject', 'merge', 'keep_separate', 'apply', 'dismiss']) }), req.body);
    await resolveReview(ctx, uuidParam(req), action, req.user!.id);
    res.status(204).end();
  });

  /* Competitions */
  r.get('/competitions', async (req, res) => {
    const q = parse(page.extend({ q: z.string().max(100).optional(), status: z.enum(COMPETITION_STATUSES).optional() }), req.query);
    const where = and(
      q.status ? eq(competitions.status, q.status) : sql`${competitions.status} <> 'merged'`,
      q.q ? or(ilike(competitions.title, `%${q.q}%`), ilike(organizers.name, `%${q.q}%`), ilike(competitions.city, `%${q.q}%`)) : undefined,
    );
    const rows = await ctx.db
      .select({
        id: competitions.id,
        title: competitions.title,
        organizer: organizers.name,
        city: competitions.city,
        status: competitions.status,
        verificationStatus: competitions.verificationStatus,
        confidence: competitions.confidence,
        deadline: competitionRegistrations.deadline,
        finaleDate: competitions.finaleDate,
        posterAssetId: competitions.posterAssetId,
        firstDiscoveredAt: competitions.firstDiscoveredAt,
        sources: sql<number>`(select count(*)::int from ${competitionSources} where ${competitionSources.competitionId} = ${competitions.id})`,
      })
      .from(competitions)
      .leftJoin(organizers, eq(organizers.id, competitions.organizerId))
      .leftJoin(competitionRegistrations, eq(competitionRegistrations.competitionId, competitions.id))
      .where(where)
      .orderBy(desc(competitions.firstDiscoveredAt))
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize);
    const [{ total }] = (await ctx.db.select({ total: sql<number>`count(*)::int` }).from(competitions).leftJoin(organizers, eq(organizers.id, competitions.organizerId)).where(where)) as [{ total: number }];
    res.json({ items: rows.map((r) => ({ ...r, posterUrl: assetUrl(r.posterAssetId) })), total, page: q.page, pageSize: q.pageSize });
  });

  r.get('/competitions/:id', async (req, res) => {
    const data = await loadCompetitionInput(ctx.db, uuidParam(req));
    if (!data) throw new HttpError(404, 'Not found');
    const c = data.competition;
    res.json({
      input: data.input,
      meta: { id: c.id, slug: c.slug, status: c.status, verificationStatus: c.verificationStatus, confidence: c.confidence, provenance: c.provenance, originalText: c.originalText, posterUrl: assetUrl(c.posterAssetId), mergedIntoId: c.mergedIntoId },
    });
  });

  r.put('/competitions/:id', async (req, res) => {
    res.json(await adminUpdateCompetition(ctx, uuidParam(req), parse(competitionInputSchema, req.body)));
  });

  r.post('/competitions', async (req, res) => {
    const id = await adminCreateCompetition(ctx, parse(competitionInputSchema, req.body), req.user!.id);
    res.status(201).json({ id });
  });

  r.post('/competitions/:id/status', async (req, res) => {
    const { action } = parse(z.object({ action: z.enum(['verify', 'reject', 'restore', 'expire']) }), req.body);
    await setCompetitionStatus(ctx, uuidParam(req), action);
    res.status(204).end();
  });

  r.post('/competitions/:id/merge', async (req, res) => {
    const { targetId } = parse(z.object({ targetId: z.uuid() }), req.body);
    await mergeCompetitions(ctx, uuidParam(req), targetId);
    res.status(204).end();
  });

  /* Announcements (all submissions & discovered items) */
  r.get('/announcements', async (req, res) => {
    const q = parse(page.extend({ status: z.enum(ANNOUNCEMENT_STATUSES).optional() }), req.query);
    const rows = await ctx.db
      .select({ a: sourceAnnouncements, competitionId: competitionSources.competitionId, submitter: users.email, source: discoverySources.name })
      .from(sourceAnnouncements)
      .leftJoin(competitionSources, eq(competitionSources.announcementId, sourceAnnouncements.id))
      .leftJoin(users, eq(users.id, sourceAnnouncements.submittedByUserId))
      .leftJoin(discoverySources, eq(discoverySources.id, sourceAnnouncements.sourceId))
      .where(q.status ? eq(sourceAnnouncements.status, q.status) : undefined)
      .orderBy(desc(sourceAnnouncements.discoveredAt))
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize);
    res.json(
      rows.map(({ a, competitionId, submitter, source }) => ({
        id: a.id,
        platform: a.platform,
        url: a.url,
        title: a.title,
        text: a.rawText?.slice(0, 300) ?? null,
        posterUrl: assetUrl(a.imageAssetId),
        status: a.status,
        statusDetail: a.statusDetail,
        submittedVia: a.submittedVia,
        submitter,
        source,
        attempts: a.attempts,
        competitionId,
        discoveredAt: a.discoveredAt,
      })),
    );
  });

  r.post('/announcements/:id/reprocess', async (req, res) => {
    const id = uuidParam(req);
    await ctx.db.delete(competitionSources).where(eq(competitionSources.announcementId, id));
    await ctx.db.update(sourceAnnouncements).set({ status: 'pending', statusDetail: 'Queued for reprocessing' }).where(eq(sourceAnnouncements.id, id));
    await ctx.queue.send('process-announcement', { announcementId: id });
    res.status(202).json({ queued: true });
  });

  /* Discovery sources */
  r.get('/sources', async (_req, res) => {
    await refreshSourceHealth(ctx);
    const rows = await ctx.db.select().from(discoverySources).orderBy(discoverySources.name);
    const budgets = new Map(await Promise.all(SEARCH_PROVIDERS.map(async (p) => [p.type as string, await providerBudget(ctx.db, p, ctx.now())] as const)));
    res.json(rows.map((s) => ({ ...s, mode: ADAPTERS[s.type]?.mode ?? 'pull', budget: budgets.get(s.type) ?? null })));
  });

  const sourceConfig = z.record(z.string(), z.unknown()).refine((c) => JSON.stringify(c).length < 20_000, 'Config too large');
  r.post('/sources', async (req, res) => {
    const input = parse(z.object({ type: z.enum(DISCOVERY_SOURCE_TYPES), key: z.string().regex(/^[a-z0-9_-]{2,40}$/), name: z.string().min(2).max(80), description: z.string().max(300).optional(), config: sourceConfig.default({}) }), req.body);
    const [row] = await ctx.db.insert(discoverySources).values(input).onConflictDoNothing().returning();
    if (!row) throw new HttpError(409, 'A source with this key already exists');
    await refreshSourceHealth(ctx);
    res.status(201).json(row);
  });

  r.patch('/sources/:id', async (req, res) => {
    const input = parse(z.object({ enabled: z.boolean().optional(), name: z.string().min(2).max(80).optional(), config: sourceConfig.optional() }), req.body);
    await ctx.db.update(discoverySources).set(input).where(eq(discoverySources.id, uuidParam(req)));
    await refreshSourceHealth(ctx);
    res.status(204).end();
  });

  r.post('/discovery/run', async (req, res) => {
    const { sourceKeys } = parse(z.object({ sourceKeys: z.array(z.string()).optional() }), req.body ?? {});
    await ctx.queue.send('run-discovery', { trigger: 'manual', sourceKeys }, { singletonKey: 'manual-discovery' });
    res.status(202).json({ queued: true });
  });

  /* Search keywords */
  r.get('/keywords', async (_req, res) => {
    res.json(await ctx.db.select().from(searchKeywords).orderBy(desc(searchKeywords.enabled), searchKeywords.generated, searchKeywords.query));
  });
  r.post('/keywords', async (req, res) => {
    const input = parse(z.object({ query: z.string().trim().min(3).max(200), language: z.string().min(2).max(8).default('en'), region: z.string().max(40).optional() }), req.body);
    const [row] = await ctx.db.insert(searchKeywords).values(input).onConflictDoNothing().returning();
    if (!row) throw new HttpError(409, 'Keyword already exists');
    res.status(201).json(row);
  });
  r.patch('/keywords/:id', async (req, res) => {
    const input = parse(z.object({ enabled: z.boolean() }), req.body);
    await ctx.db.update(searchKeywords).set(input).where(eq(searchKeywords.id, uuidParam(req)));
    res.status(204).end();
  });
  r.delete('/keywords/:id', async (req, res) => {
    await ctx.db.delete(searchKeywords).where(eq(searchKeywords.id, uuidParam(req)));
    res.status(204).end();
  });

  /* Jobs & logs */
  r.get('/jobs', async (_req, res) => {
    res.json(await ctx.db.select().from(discoveryJobs).orderBy(desc(discoveryJobs.startedAt)).limit(50));
  });
  r.get('/extraction-logs', async (req, res) => {
    const q = parse(page.extend({ announcementId: z.uuid().optional(), failedOnly: z.enum(['true', 'false']).optional() }), req.query);
    const rows = await ctx.db
      .select({ log: aiExtractionLogs, url: sourceAnnouncements.url, platform: sourceAnnouncements.platform })
      .from(aiExtractionLogs)
      .leftJoin(sourceAnnouncements, eq(sourceAnnouncements.id, aiExtractionLogs.announcementId))
      .where(and(q.announcementId ? eq(aiExtractionLogs.announcementId, q.announcementId) : undefined, q.failedOnly === 'true' ? or(eq(aiExtractionLogs.validated, false), sql`${aiExtractionLogs.error} is not null`) : undefined))
      .orderBy(desc(aiExtractionLogs.createdAt))
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize);
    res.json(rows.map(({ log, url, platform }) => ({ ...log, url, platform })));
  });

  /* Users */
  r.get('/users', async (_req, res) => {
    const rows = await ctx.db
      .select({ id: users.id, email: users.email, displayName: users.displayName, role: users.role, telegramLinked: sql<boolean>`${users.telegramChatId} is not null`, disabledAt: users.disabledAt, lastLoginAt: users.lastLoginAt, createdAt: users.createdAt })
      .from(users)
      .orderBy(desc(users.createdAt))
      .limit(500);
    res.json(rows);
  });
  r.patch('/users/:id', async (req, res) => {
    const id = uuidParam(req);
    const input = parse(z.object({ role: z.enum(['user', 'admin']).optional(), disabled: z.boolean().optional() }), req.body);
    if (id === req.user!.id && (input.role === 'user' || input.disabled)) throw new HttpError(400, 'You cannot demote or disable yourself');
    await ctx.db
      .update(users)
      .set({ ...(input.role ? { role: input.role } : {}), ...(input.disabled !== undefined ? { disabledAt: input.disabled ? new Date() : null } : {}) })
      .where(eq(users.id, id));
    if (input.disabled) await destroyUserSessions(ctx.db, id);
    res.status(204).end();
  });

  /* Notification delivery monitoring */
  r.get('/notifications', async (req, res) => {
    const q = parse(page.extend({ status: z.enum(NOTIFICATION_STATUSES).optional(), channel: z.enum(NOTIFICATION_CHANNELS).optional() }), req.query);
    const rows = await ctx.db
      .select({ n: notifications, email: users.email })
      .from(notifications)
      .innerJoin(users, eq(users.id, notifications.userId))
      .where(and(q.status ? eq(notifications.status, q.status) : undefined, q.channel ? eq(notifications.channel, q.channel) : sql`${notifications.channel} <> 'in_app'`, gte(notifications.createdAt, new Date(Date.now() - 30 * 86_400_000))))
      .orderBy(desc(notifications.createdAt))
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize);
    res.json(rows.map(({ n, email }) => ({ ...n, email })));
  });

  /* Settings */
  r.get('/settings', async (_req, res) => {
    res.json(await getSettings(ctx.db, ctx.env.BRAND_NAME));
  });
  r.put('/settings', async (req, res) => {
    const next = await updateSettings(ctx.db, parse(settingsSchema.partial(), req.body));
    await applyDiscoverySchedule(ctx, next.discoveryFrequency);
    res.json(next);
  });

  /* Bulk helper used by the review screen */
  r.post('/competitions/bulk-status', async (req, res) => {
    const { ids, action } = parse(z.object({ ids: z.array(z.uuid()).min(1).max(100), action: z.enum(['verify', 'reject']) }), req.body);
    const found = await ctx.db.select({ id: competitions.id }).from(competitions).where(inArray(competitions.id, ids));
    for (const f of found) await setCompetitionStatus(ctx, f.id, action);
    res.json({ updated: found.length });
  });

  return r;
}
