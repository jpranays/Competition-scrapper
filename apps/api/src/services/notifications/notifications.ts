import { and, eq, gte, inArray, isNotNull, isNull, lte, notInArray, or, sql } from 'drizzle-orm';
import { daysUntil, formatInrCompact, formatIsoDate, type NotificationChannel, type NotificationType } from '@surtaal/shared';
import type { AppContext } from '../../context';
import {
  competitionRegistrations,
  competitionRounds,
  competitions,
  notificationPreferences,
  notifications,
  organizers,
  userCompetitions,
  userMatches,
  users,
} from '../../db/schema';
import { appLink } from '../../lib/links';
import { loadAsset } from '../assets';
import { primarySourceSql } from '../competitions/read';
import type { OutgoingMessage } from './channels';

const INACTIVE = ['rejected', 'merged', 'expired', 'under_review'] as const;
const MAX_ATTEMPTS = 3;

/* Helpers ------------------------------------------------------------------- */

interface CompetitionSummary {
  id: string;
  slug: string;
  title: string;
  organizer: string | null;
  city: string | null;
  mode: string | null;
  deadline: string | null;
  finaleDate: string | null;
  prize: number | null;
  registrationUrl: string | null;
  sourceUrl: string | null;
  posterAssetId: string | null;
  status: string;
}

async function loadSummary(ctx: AppContext, competitionId: string): Promise<CompetitionSummary | null> {
  const [row] = await ctx.db
    .select({
      id: competitions.id,
      slug: competitions.slug,
      title: competitions.title,
      organizer: organizers.name,
      city: competitions.city,
      mode: competitions.mode,
      deadline: competitionRegistrations.deadline,
      finaleDate: competitions.finaleDate,
      prize: competitions.totalPrizeInr,
      registrationUrl: competitionRegistrations.url,
      posterAssetId: competitions.posterAssetId,
      status: competitions.status,
      source: primarySourceSql,
    })
    .from(competitions)
    .leftJoin(organizers, eq(organizers.id, competitions.organizerId))
    .leftJoin(competitionRegistrations, eq(competitionRegistrations.competitionId, competitions.id))
    .where(eq(competitions.id, competitionId));
  if (!row) return null;
  const { source, ...rest } = row;
  return { ...rest, deadline: row.deadline ?? null, registrationUrl: row.registrationUrl ?? null, sourceUrl: source?.url ?? null };
}

export function describeCompetition(c: CompetitionSummary, today: string): string {
  const lines = [
    c.organizer ? `By ${c.organizer}` : null,
    [c.city, c.mode === 'online' ? 'Online' : c.mode === 'hybrid' ? 'Online + offline' : null].filter(Boolean).join(' · ') || null,
    c.deadline ? `Registration deadline: ${formatIsoDate(c.deadline)} (${relDays(c.deadline, today)})` : 'Registration deadline: not stated',
    c.finaleDate ? `Finale: ${formatIsoDate(c.finaleDate)}` : null,
    c.prize ? `Prizes: ${formatInrCompact(c.prize)}` : null,
  ];
  return lines.filter(Boolean).join('\n');
}

function relDays(iso: string, today: string): string {
  const d = daysUntil(iso, today);
  if (d < 0) return 'closed';
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  return `in ${d} days`;
}

/** 'YYYY-MM-DD' at HH:MM India time → Date. */
export function indiaTime(isoDate: string, hhmm: string): Date {
  return new Date(`${isoDate}T${hhmm}:00+05:30`);
}

interface Recipient {
  userId: string;
  email: string;
  telegramChatId: string | null;
  telegramEnabled: boolean;
  emailEnabled: boolean;
}

function channelsFor(ctx: AppContext, r: Recipient): NotificationChannel[] {
  const out: NotificationChannel[] = ['in_app'];
  if (ctx.telegram && r.telegramChatId && r.telegramEnabled) out.push('telegram');
  if (ctx.email && r.emailEnabled) out.push('email');
  return out;
}

async function insertForChannels(
  ctx: AppContext,
  r: Recipient,
  n: { type: NotificationType; competitionId: string | null; key: string; title: string; body: string; scheduledFor?: Date; payload?: Record<string, unknown> },
): Promise<number> {
  const rows = channelsFor(ctx, r).map((channel) => ({
    userId: r.userId,
    competitionId: n.competitionId,
    type: n.type,
    channel,
    dedupeKey: `${n.key}:${channel}`,
    title: n.title,
    body: n.body,
    payload: n.payload ?? {},
    scheduledFor: n.scheduledFor ?? ctx.now(),
    // In-app notifications are "delivered" by being stored.
    status: channel === 'in_app' ? ('sent' as const) : ('pending' as const),
    sentAt: channel === 'in_app' ? ctx.now() : null,
  }));
  const inserted = await ctx.db.insert(notifications).values(rows).onConflictDoNothing({ target: notifications.dedupeKey }).returning({ id: notifications.id });
  return inserted.length;
}

const recipientSelect = {
  userId: users.id,
  email: users.email,
  telegramChatId: users.telegramChatId,
  telegramEnabled: sql<boolean>`coalesce(${notificationPreferences.telegramEnabled}, true)`,
  emailEnabled: sql<boolean>`coalesce(${notificationPreferences.emailEnabled}, false)`,
};

/* New matches ---------------------------------------------------------------- */

export async function queueNewMatchNotifications(ctx: AppContext, competitionId: string): Promise<number> {
  const c = await loadSummary(ctx, competitionId);
  const today = ctx.today();
  if (!c || (INACTIVE as readonly string[]).includes(c.status)) return 0;
  if (c.deadline && c.deadline < today) return 0; // never announce closed opportunities as new
  if (!c.deadline && c.finaleDate && c.finaleDate < today) return 0;

  const recipients = await ctx.db
    .select({ ...recipientSelect, score: userMatches.score })
    .from(userMatches)
    .innerJoin(users, eq(users.id, userMatches.userId))
    .leftJoin(notificationPreferences, eq(notificationPreferences.userId, users.id))
    .leftJoin(userCompetitions, and(eq(userCompetitions.userId, users.id), eq(userCompetitions.competitionId, competitionId)))
    .where(
      and(
        eq(userMatches.competitionId, competitionId),
        isNull(users.disabledAt),
        sql`${userMatches.eligibility} <> 'ineligible'`,
        sql`${userMatches.score} >= coalesce(${notificationPreferences.minMatchScore}, 60)`,
        sql`coalesce(${notificationPreferences.notifyNewMatches}, true)`,
        sql`coalesce(${userCompetitions.hidden}, false) = false`,
      ),
    );
  let count = 0;
  for (const r of recipients) {
    count += await insertForChannels(ctx, r, {
      type: 'new_match',
      competitionId,
      key: `new_match:${competitionId}:${r.userId}`,
      title: `New match (${r.score}%): ${c.title}`,
      body: describeCompetition(c, today),
    });
  }
  return count;
}

/* Updates to tracked competitions --------------------------------------------- */

const FIELD_LABELS: Record<string, string> = {
  registrationDeadline: 'registration deadline',
  finaleDate: 'finale date',
  venue: 'venue',
  registrationUrl: 'registration link',
  mode: 'format',
  rounds: 'audition schedule',
};

export async function queueUpdateNotifications(ctx: AppContext, competitionId: string, changedFields: string[]): Promise<number> {
  if (changedFields.length === 0) return 0;
  const c = await loadSummary(ctx, competitionId);
  if (!c) return 0;
  const recipients = await ctx.db
    .select(recipientSelect)
    .from(userCompetitions)
    .innerJoin(users, eq(users.id, userCompetitions.userId))
    .leftJoin(notificationPreferences, eq(notificationPreferences.userId, users.id))
    .where(
      and(
        eq(userCompetitions.competitionId, competitionId),
        or(eq(userCompetitions.saved, true), sql`${userCompetitions.status} <> 'none'`),
        eq(userCompetitions.hidden, false),
        isNull(users.disabledAt),
        sql`coalesce(${notificationPreferences.notifyUpdates}, true)`,
      ),
    );
  const what = changedFields.map((f) => FIELD_LABELS[f] ?? f).join(', ');
  const version = `${c.deadline ?? ''}|${c.finaleDate ?? ''}|${c.registrationUrl ?? ''}|${changedFields.sort().join(',')}`;
  let count = 0;
  for (const r of recipients) {
    count += await insertForChannels(ctx, r, {
      type: 'competition_updated',
      competitionId,
      key: `update:${competitionId}:${r.userId}:${hashString(version)}`,
      title: `Updated: ${c.title}`,
      body: `New information about the ${what}.\n\n${describeCompetition(c, ctx.today())}`,
    });
  }
  return count;
}

function hashString(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/* Reminder planning (idempotent; run hourly) --------------------------------- */

export async function planReminders(ctx: AppContext): Promise<{ deadline: number; audition: number; personal: number }> {
  const today = ctx.today();
  const now = ctx.now();
  let deadline = 0;
  let audition = 0;
  let personal = 0;

  // 1. Registration-deadline reminders for saved/interested competitions (+ strong matches if opted in).
  const tracked = await ctx.db
    .select({
      ...recipientSelect,
      competitionId: competitions.id,
      deadline: competitionRegistrations.deadline,
      reminderDays: sql<number[]>`coalesce(${notificationPreferences.reminderDays}, '{7,3,1}'::int[])`,
    })
    .from(userCompetitions)
    .innerJoin(users, eq(users.id, userCompetitions.userId))
    .innerJoin(competitions, eq(competitions.id, userCompetitions.competitionId))
    .innerJoin(competitionRegistrations, eq(competitionRegistrations.competitionId, competitions.id))
    .leftJoin(notificationPreferences, eq(notificationPreferences.userId, users.id))
    .where(
      and(
        isNull(users.disabledAt),
        eq(userCompetitions.hidden, false),
        or(eq(userCompetitions.status, 'interested'), and(eq(userCompetitions.saved, true), eq(userCompetitions.status, 'none'))),
        notInArray(competitions.status, [...INACTIVE]),
        isNotNull(competitionRegistrations.deadline),
        gte(competitionRegistrations.deadline, today),
      ),
    );

  const strong = await ctx.db
    .select({
      ...recipientSelect,
      competitionId: competitions.id,
      deadline: competitionRegistrations.deadline,
      reminderDays: sql<number[]>`coalesce(${notificationPreferences.reminderDays}, '{7,3,1}'::int[])`,
    })
    .from(userMatches)
    .innerJoin(users, eq(users.id, userMatches.userId))
    .innerJoin(notificationPreferences, eq(notificationPreferences.userId, users.id))
    .innerJoin(competitions, eq(competitions.id, userMatches.competitionId))
    .innerJoin(competitionRegistrations, eq(competitionRegistrations.competitionId, competitions.id))
    .leftJoin(userCompetitions, and(eq(userCompetitions.userId, users.id), eq(userCompetitions.competitionId, competitions.id)))
    .where(
      and(
        eq(notificationPreferences.remindForStrongMatches, true),
        isNull(users.disabledAt),
        sql`${userMatches.score} >= greatest(70, ${notificationPreferences.minMatchScore})`,
        sql`${userMatches.eligibility} <> 'ineligible'`,
        sql`${userCompetitions.userId} is null`,
        notInArray(competitions.status, [...INACTIVE]),
        isNotNull(competitionRegistrations.deadline),
        gte(competitionRegistrations.deadline, today),
      ),
    );

  const summaries = new Map<string, CompetitionSummary | null>();
  const summary = async (id: string) => {
    if (!summaries.has(id)) summaries.set(id, await loadSummary(ctx, id));
    return summaries.get(id)!;
  };

  for (const row of [...tracked, ...strong]) {
    if (!row.deadline) continue;
    const left = daysUntil(row.deadline, today);
    const days = [...new Set(row.reminderDays)].filter((d) => d >= 0).sort((a, b) => a - b);
    const bucket = days.find((d) => d >= left); // one reminder per bucket; late savers don't get a burst
    if (bucket === undefined) continue;
    const c = await summary(row.competitionId);
    if (!c) continue;
    const dueDate = shiftDate(row.deadline, -bucket);
    const scheduledFor = new Date(Math.max(now.getTime(), indiaTime(dueDate, '09:00').getTime()));
    deadline += await insertForChannels(ctx, row, {
      type: 'deadline_reminder',
      competitionId: row.competitionId,
      key: `deadline:${row.competitionId}:${row.userId}:${bucket}:${row.deadline}`,
      title: left === 0 ? `Registration closes today: ${c.title}` : `Registration closes ${relDays(row.deadline, today)}: ${c.title}`,
      body: describeCompetition(c, today),
      scheduledFor,
      payload: { deadline: row.deadline, bucket },
    });
  }

  // 2. Audition-day reminders for people who applied / are scheduled / shortlisted.
  const auditions = await ctx.db
    .select({ ...recipientSelect, competitionId: competitions.id, roundId: competitionRounds.id, roundName: competitionRounds.name, startDate: competitionRounds.startDate, venue: competitionRounds.venue, platform: competitionRounds.onlinePlatform, title: competitions.title })
    .from(userCompetitions)
    .innerJoin(users, eq(users.id, userCompetitions.userId))
    .innerJoin(competitions, eq(competitions.id, userCompetitions.competitionId))
    .innerJoin(competitionRounds, eq(competitionRounds.competitionId, competitions.id))
    .leftJoin(notificationPreferences, eq(notificationPreferences.userId, users.id))
    .where(
      and(
        isNull(users.disabledAt),
        inArray(userCompetitions.status, ['applied', 'audition_scheduled', 'shortlisted']),
        sql`coalesce(${notificationPreferences.auditionDayReminder}, true)`,
        eq(competitionRounds.startDate, today),
        notInArray(competitions.status, ['rejected', 'merged']),
      ),
    );
  for (const a of auditions) {
    audition += await insertForChannels(ctx, a, {
      type: 'audition_reminder',
      competitionId: a.competitionId,
      key: `audition:${a.roundId}:${a.userId}:${a.startDate}`,
      title: `Today: ${a.roundName ?? 'Audition'} — ${a.title}`,
      body: [a.venue ? `Venue: ${a.venue}` : null, a.platform ? `Online: ${a.platform}` : null, 'All the best! 🎤'].filter(Boolean).join('\n'),
      scheduledFor: new Date(Math.max(now.getTime(), indiaTime(today, '07:00').getTime())),
    });
  }

  // 3. Personal reminders set by the user.
  const soon = new Date(now.getTime() + 60 * 60 * 1000);
  const personalRows = await ctx.db
    .select({ ...recipientSelect, competitionId: userCompetitions.competitionId, reminderAt: userCompetitions.reminderAt, reminderNote: userCompetitions.reminderNote, title: competitions.title })
    .from(userCompetitions)
    .innerJoin(users, eq(users.id, userCompetitions.userId))
    .innerJoin(competitions, eq(competitions.id, userCompetitions.competitionId))
    .leftJoin(notificationPreferences, eq(notificationPreferences.userId, users.id))
    .where(and(isNull(users.disabledAt), isNotNull(userCompetitions.reminderAt), lte(userCompetitions.reminderAt, soon)));
  for (const p of personalRows) {
    if (!p.reminderAt || now.getTime() - p.reminderAt.getTime() > 24 * 3600 * 1000) continue; // don't resurrect old reminders
    personal += await insertForChannels(ctx, p, {
      type: 'personal_reminder',
      competitionId: p.competitionId,
      key: `personal:${p.competitionId}:${p.userId}:${p.reminderAt.toISOString()}`,
      title: `Reminder: ${p.title}`,
      body: p.reminderNote ?? 'You asked to be reminded about this opportunity.',
      scheduledFor: p.reminderAt,
    });
  }

  return { deadline, audition, personal };
}

function shiftDate(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/* Dispatch (run every minute) ------------------------------------------------- */

export async function dispatchDueNotifications(ctx: AppContext, limit = 50): Promise<{ sent: number; failed: number; cancelled: number }> {
  const claimed = await ctx.db.execute<{ id: string }>(sql`
    update ${notifications} set attempts = attempts + 1
    where id in (
      select id from ${notifications}
      where status = 'pending' and scheduled_for <= ${ctx.now().toISOString()}::timestamptz
      order by scheduled_for
      limit ${limit}
      for update skip locked
    )
    returning id`);
  const ids = claimed.rows.map((r) => r.id);
  if (ids.length === 0) return { sent: 0, failed: 0, cancelled: 0 };
  const rows = await ctx.db
    .select({ n: notifications, email: users.email, chatId: users.telegramChatId })
    .from(notifications)
    .innerJoin(users, eq(users.id, notifications.userId))
    .where(inArray(notifications.id, ids));

  let sent = 0;
  let failed = 0;
  let cancelled = 0;
  const today = ctx.today();
  for (const { n, email, chatId } of rows) {
    const c = n.competitionId ? await loadSummary(ctx, n.competitionId) : null;
    const cancel = async (reason: string) => {
      cancelled++;
      await ctx.db.update(notifications).set({ status: 'cancelled', lastError: reason }).where(eq(notifications.id, n.id));
    };
    if (n.competitionId && (!c || ['rejected', 'merged'].includes(c.status))) {
      await cancel('competition no longer active');
      continue;
    }
    if (c && (n.type === 'new_match' || n.type === 'deadline_reminder')) {
      if (c.status === 'expired' || (c.deadline && c.deadline < today)) {
        await cancel('registration closed');
        continue;
      }
      if (n.type === 'deadline_reminder' && n.payload.deadline !== c.deadline) {
        await cancel('deadline changed; superseded');
        continue;
      }
    }
    const poster = c?.posterAssetId && n.channel === 'telegram' ? await loadAsset(ctx.db, c.posterAssetId) : null;
    const msg: OutgoingMessage = {
      title: n.title,
      body: n.body,
      appUrl: c ? appLink(ctx.env.APP_URL, `/opportunities/${c.id}`) : null,
      registrationUrl: c?.registrationUrl ?? null,
      sourceUrl: c?.sourceUrl ?? null,
      competitionId: c?.id ?? null,
      poster: poster ? { data: poster.data, mimeType: poster.mimeType } : null,
    };
    try {
      if (n.channel === 'telegram') {
        if (!ctx.telegram || !chatId) throw new Error('Telegram not configured or not linked');
        await ctx.telegram.send(chatId, msg);
      } else if (n.channel === 'email') {
        if (!ctx.email) throw new Error('Email not configured');
        await ctx.email.send(email, msg);
      }
      sent++;
      await ctx.db.update(notifications).set({ status: 'sent', sentAt: ctx.now(), lastError: null }).where(eq(notifications.id, n.id));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const final = n.attempts >= MAX_ATTEMPTS;
      if (final) failed++;
      ctx.logger.warn({ err: message, notification: n.id, channel: n.channel }, 'notification delivery failed');
      await ctx.db
        .update(notifications)
        .set({
          status: final ? 'failed' : 'pending',
          lastError: message.slice(0, 500),
          scheduledFor: new Date(ctx.now().getTime() + 5 * 60_000 * n.attempts),
        })
        .where(eq(notifications.id, n.id));
    }
  }
  return { sent, failed, cancelled };
}
