import { sql } from 'drizzle-orm';
import type { DiscoveryFrequency } from '@surtaal/shared';
import type { AppContext } from '../context';
import { competitions } from '../db/schema';
import { purgeExpiredSessions } from '../services/auth/sessions';
import { runDiscovery } from '../services/discovery/runner';
import { processAnnouncement } from '../services/ingest/pipeline';
import { recomputeMatches } from '../services/match-store';
import { dispatchDueNotifications, planReminders } from '../services/notifications/notifications';
import { discoveryCron, getSettings } from '../services/settings';

const TZ = 'Asia/Kolkata';

/** Mark competitions whose events are over as expired. */
export async function expireCompetitions(ctx: AppContext): Promise<number> {
  const today = ctx.today();
  const res = await ctx.db.execute(sql`
    update ${competitions} c set status = 'expired'
    where c.status in ('discovered','verified','under_review')
      and (
        (c.finale_date is not null and c.finale_date < ${today})
        or (c.finale_date is null
            and exists (select 1 from competition_registrations r where r.competition_id = c.id and r.deadline < ${today})
            and not exists (select 1 from competition_rounds rd where rd.competition_id = c.id and coalesce(rd.end_date, rd.start_date) >= ${today}))
      )`);
  return res.rowCount ?? 0;
}

export async function registerJobHandlers(ctx: AppContext) {
  const q = ctx.queue;
  await q.work('process-announcement', async ({ announcementId }) => {
    await processAnnouncement(ctx, announcementId);
  });
  await q.work('run-discovery', async ({ trigger, sourceKeys }) => {
    const summary = await runDiscovery(ctx, trigger, sourceKeys);
    ctx.logger.info({ summary }, 'discovery run finished');
  });
  await q.work('plan-reminders', async () => {
    const r = await planReminders(ctx);
    if (r.deadline + r.audition + r.personal) ctx.logger.info(r, 'reminders planned');
  });
  await q.work('dispatch-notifications', async () => {
    const r = await dispatchDueNotifications(ctx);
    if (r.sent + r.failed + r.cancelled) ctx.logger.info(r, 'notifications dispatched');
  });
  await q.work('daily-maintenance', async () => {
    const expired = await expireCompetitions(ctx);
    const matches = await recomputeMatches(ctx.db, ctx.today());
    await purgeExpiredSessions(ctx.db);
    ctx.logger.info({ expired, matches }, 'daily maintenance done');
  });
  await q.work('recompute-matches', async ({ userId, competitionId }) => {
    await recomputeMatches(ctx.db, ctx.today(), { userId, competitionId });
  });
}

export async function applyDiscoverySchedule(ctx: AppContext, frequency?: DiscoveryFrequency) {
  const f = frequency ?? (await getSettings(ctx.db)).discoveryFrequency;
  const cron = discoveryCron(f);
  if (cron) await ctx.queue.schedule('run-discovery', cron, TZ);
  else await ctx.queue.unschedule('run-discovery');
}

export async function scheduleRecurringJobs(ctx: AppContext) {
  await applyDiscoverySchedule(ctx);
  await ctx.queue.schedule('dispatch-notifications', '* * * * *', TZ);
  await ctx.queue.schedule('plan-reminders', '7 * * * *', TZ);
  await ctx.queue.schedule('daily-maintenance', '23 3 * * *', TZ);
}
