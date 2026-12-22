import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { competitionInputSchema, type CompetitionInput, type FieldProvenance } from '@surtaal/shared';
import type { AppContext } from '../context';
import {
  adminReviews,
  competitionSources,
  competitions,
  fieldCorrections,
  notifications,
  sourceAnnouncements,
  userCompetitions,
  userMatches,
} from '../db/schema';
import { normalizePhone } from '../lib/normalize';
import { createCompetition, loadCompetitionInput, mergeInputs, replaceCompetition } from './competitions/write';
import { recomputeMatches } from './match-store';
import { queueNewMatchNotifications, queueUpdateNotifications } from './notifications/notifications';
import { createAnnouncement } from './ingest/pipeline';
import { NotFoundError } from './tracking';

export class BadRequestError extends Error {}

const TRACKED_FIELDS: [string, (i: CompetitionInput) => unknown][] = [
  ['title', (i) => i.title],
  ['organizer', (i) => i.organizerName],
  ['registrationDeadline', (i) => i.registration.deadline],
  ['registrationOpensOn', (i) => i.registration.opensOn],
  ['registrationUrl', (i) => i.registration.url],
  ['feeInr', (i) => i.registration.feeInr],
  ['totalPrizeInr', (i) => i.totalPrizeInr],
  ['finaleDate', (i) => i.finaleDate],
  ['venue', (i) => i.venue],
  ['city', (i) => i.city],
  ['mode', (i) => i.mode],
  ['age', (i) => [i.eligibility.minAge, i.eligibility.maxAge]],
  ['contactPhones', (i) => i.registration.phones],
  ['contactEmails', (i) => i.registration.emails],
  ['rounds', (i) => i.rounds],
];
const IMPORTANT = new Set(['registrationDeadline', 'finaleDate', 'venue', 'registrationUrl', 'mode', 'rounds']);

function diffFields(a: CompetitionInput, b: CompetitionInput): string[] {
  return TRACKED_FIELDS.filter(([, get]) => JSON.stringify(get(a)) !== JSON.stringify(get(b))).map(([f]) => f);
}

/** Admin edit: every changed field becomes admin-verified and is protected from automatic merges. */
export async function adminUpdateCompetition(ctx: AppContext, id: string, input: CompetitionInput) {
  const current = await loadCompetitionInput(ctx.db, id);
  if (!current) throw new NotFoundError('Competition not found');
  const changed = diffFields(current.input, input);
  const provenance: Record<string, FieldProvenance> = { ...current.competition.provenance };
  for (const f of changed) provenance[f] = 'admin_verified';
  await ctx.db.transaction((tx) => replaceCompetition(tx, id, input, { provenance }));
  await recomputeMatches(ctx.db, ctx.today(), { competitionId: id });
  const important = changed.filter((f) => IMPORTANT.has(f));
  if (important.length) await queueUpdateNotifications(ctx, id, important);
  return { changed };
}

export async function adminCreateCompetition(ctx: AppContext, input: CompetitionInput, adminId: string) {
  const provenance = Object.fromEntries(TRACKED_FIELDS.map(([f]) => [f, 'admin_verified' as const]));
  const id = await ctx.db.transaction(async (tx) => {
    const competitionId = await createCompetition(tx, input, {
      status: input.status ?? 'verified',
      verificationStatus: input.verificationStatus ?? 'verified',
      provenance,
      confidence: 1,
    });
    return competitionId;
  });
  if (input.sourceUrl) {
    // Preserve the original source link for verification.
    const ann = await createAnnouncement(ctx, {
      enqueue: false,
      platform: 'manual',
      url: input.sourceUrl,
      title: input.title,
      submittedVia: 'admin',
      submittedByUserId: adminId,
    });
    await ctx.db.update(sourceAnnouncements).set({ status: 'linked', statusDetail: 'Added manually by admin' }).where(eq(sourceAnnouncements.id, ann.id));
    await ctx.db.insert(competitionSources).values({ competitionId: id, announcementId: ann.id, isPrimary: true, matchedBy: 'manual' }).onConflictDoNothing();
  }
  await recomputeMatches(ctx.db, ctx.today(), { competitionId: id });
  await queueNewMatchNotifications(ctx, id);
  return id;
}

export async function setCompetitionStatus(ctx: AppContext, id: string, action: 'verify' | 'reject' | 'restore' | 'expire') {
  const c = await ctx.db.query.competitions.findFirst({ where: eq(competitions.id, id) });
  if (!c) throw new NotFoundError('Competition not found');
  const patch =
    action === 'verify'
      ? { status: 'verified' as const, verificationStatus: 'verified' as const }
      : action === 'reject'
        ? { status: 'rejected' as const }
        : action === 'expire'
          ? { status: 'expired' as const }
          : { status: 'discovered' as const };
  await ctx.db.update(competitions).set(patch).where(eq(competitions.id, id));
  if (action === 'reject') {
    await ctx.db.delete(userMatches).where(eq(userMatches.competitionId, id));
    await ctx.db.update(notifications).set({ status: 'cancelled', lastError: 'competition rejected' }).where(and(eq(notifications.competitionId, id), eq(notifications.status, 'pending')));
  } else {
    await recomputeMatches(ctx.db, ctx.today(), { competitionId: id });
    if (c.status === 'under_review' && action !== 'expire') await queueNewMatchNotifications(ctx, id);
  }
}

/** Merge `sourceId` into `targetId`, keeping every source link and every user's tracking state. */
export async function mergeCompetitions(ctx: AppContext, sourceId: string, targetId: string) {
  if (sourceId === targetId) throw new BadRequestError('Cannot merge a competition into itself');
  const [src, tgt] = await Promise.all([loadCompetitionInput(ctx.db, sourceId), loadCompetitionInput(ctx.db, targetId)]);
  if (!src || !tgt) throw new NotFoundError('Competition not found');
  let important: string[] = [];
  await ctx.db.transaction(async (tx) => {
    const merged = mergeInputs(tgt.input, src.input, tgt.competition.provenance, src.competition.provenance);
    important = merged.importantChanges;
    if (merged.conflicts.length) {
      await tx.insert(adminReviews).values({
        type: 'verification',
        competitionId: targetId,
        reasons: merged.conflicts.map((c) => `Merged listings disagree on ${c.label}: kept ${c.existing}, other source says ${c.incoming}`),
      });
    }
    await replaceCompetition(tx, targetId, merged.merged, {
      provenance: merged.provenance,
      posterAssetId: tgt.competition.posterAssetId ?? src.competition.posterAssetId,
      posterHash: tgt.competition.posterHash ?? src.competition.posterHash,
      originalText: tgt.competition.originalText ?? src.competition.originalText,
    });
    await tx.update(competitionSources).set({ competitionId: targetId, matchedBy: 'admin_merge', isPrimary: false }).where(eq(competitionSources.competitionId, sourceId));
    // Carry over users' tracking without clobbering what they already have on the target.
    await tx.execute(sql`
      insert into ${userCompetitions} (user_id, competition_id, saved, hidden, status, notes, reminder_at, reminder_note, saved_at)
      select user_id, ${targetId}, saved, hidden, status, notes, reminder_at, reminder_note, saved_at from ${userCompetitions} where competition_id = ${sourceId}
      on conflict (user_id, competition_id) do update set
        saved = ${userCompetitions}.saved or excluded.saved,
        status = case when ${userCompetitions}.status = 'none' then excluded.status else ${userCompetitions}.status end,
        notes = coalesce(${userCompetitions}.notes, excluded.notes)`);
    await tx.delete(userCompetitions).where(eq(userCompetitions.competitionId, sourceId));
    await tx.delete(userMatches).where(eq(userMatches.competitionId, sourceId));
    await tx.update(notifications).set({ status: 'cancelled', lastError: 'merged into another record' }).where(and(eq(notifications.competitionId, sourceId), eq(notifications.status, 'pending')));
    await tx.update(competitions).set({ status: 'merged', mergedIntoId: targetId }).where(eq(competitions.id, sourceId));
    await tx
      .update(adminReviews)
      .set({ status: 'resolved', resolution: `merged into ${targetId}`, resolvedAt: new Date() })
      .where(and(eq(adminReviews.status, 'open'), sql`(${adminReviews.competitionId} = ${sourceId} or ${adminReviews.candidateCompetitionId} = ${sourceId})`));
  });
  await recomputeMatches(ctx.db, ctx.today(), { competitionId: targetId });
  if (important.length) await queueUpdateNotifications(ctx, targetId, important);
}

function applyCorrection(input: CompetitionInput, field: string, value: string): CompetitionInput {
  const next = structuredClone(input);
  const v = value.trim();
  const num = () => {
    const n = Number(v.replace(/[₹,\s]/g, ''));
    if (!Number.isFinite(n) || n < 0) throw new BadRequestError(`"${value}" is not a valid number`);
    return n;
  };
  const date = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new BadRequestError('Use YYYY-MM-DD for dates');
    return v;
  };
  switch (field) {
    case 'title': next.title = v; break;
    case 'organizer': next.organizerName = v || null; break;
    case 'description': next.description = v || null; break;
    case 'city': next.city = v || null; break;
    case 'state': next.state = v || null; break;
    case 'venue': next.venue = v || null; break;
    case 'mode': next.mode = (v || null) as CompetitionInput['mode']; break;
    case 'registrationDeadline': next.registration.deadline = v ? date() : null; break;
    case 'registrationOpensOn': next.registration.opensOn = v ? date() : null; break;
    case 'registrationUrl': next.registration.url = v || null; break;
    case 'feeInr': next.registration.feeInr = v ? num() : null; break;
    case 'totalPrizeInr': next.totalPrizeInr = v ? num() : null; break;
    case 'finaleDate': next.finaleDate = v ? date() : null; break;
    case 'minAge': next.eligibility.minAge = v ? num() : null; break;
    case 'maxAge': next.eligibility.maxAge = v ? num() : null; break;
    case 'contactPhones': next.registration.phones = v.split(/[,;/]/).map((p) => normalizePhone(p)).filter((p): p is string => !!p); break;
    case 'contactEmails': next.registration.emails = v.split(/[,;\s]+/).filter(Boolean); break;
    default: throw new BadRequestError('This correction must be applied by editing the opportunity');
  }
  const parsed = competitionInputSchema.safeParse(next);
  if (!parsed.success) throw new BadRequestError(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  return parsed.data;
}

export type ReviewAction = 'approve' | 'reject' | 'merge' | 'keep_separate' | 'apply' | 'dismiss';

export async function resolveReview(ctx: AppContext, reviewId: string, action: ReviewAction, adminId: string) {
  const review = await ctx.db.query.adminReviews.findFirst({ where: eq(adminReviews.id, reviewId) });
  if (!review) throw new NotFoundError('Review not found');
  if (review.status !== 'open') throw new BadRequestError('Review already resolved');
  const close = (resolution: string, status: 'resolved' | 'dismissed' = 'resolved') =>
    ctx.db.update(adminReviews).set({ status, resolution, resolvedByUserId: adminId, resolvedAt: new Date() }).where(eq(adminReviews.id, reviewId));

  switch (review.type) {
    case 'possible_duplicate': {
      if (!review.competitionId || !review.candidateCompetitionId) throw new BadRequestError('Incomplete review');
      if (action === 'merge') await mergeCompetitions(ctx, review.competitionId, review.candidateCompetitionId);
      else if (action === 'keep_separate') await setCompetitionStatus(ctx, review.competitionId, 'restore');
      else if (action === 'reject') await setCompetitionStatus(ctx, review.competitionId, 'reject');
      else if (action !== 'dismiss') throw new BadRequestError('Use merge, keep_separate, reject or dismiss');
      return close(action, action === 'dismiss' ? 'dismissed' : 'resolved');
    }
    case 'low_confidence':
    case 'verification': {
      if (!review.competitionId) throw new BadRequestError('Incomplete review');
      if (action === 'approve') await setCompetitionStatus(ctx, review.competitionId, 'verify');
      else if (action === 'reject') await setCompetitionStatus(ctx, review.competitionId, 'reject');
      else if (action !== 'dismiss') throw new BadRequestError('Use approve, reject or dismiss');
      return close(action, action === 'dismiss' ? 'dismissed' : 'resolved');
    }
    case 'user_correction': {
      const correctionId = String(review.payload.correctionId ?? '');
      const correction = await ctx.db.query.fieldCorrections.findFirst({ where: eq(fieldCorrections.id, correctionId) });
      if (!correction || !review.competitionId) throw new BadRequestError('Correction not found');
      if (action === 'apply') {
        const current = await loadCompetitionInput(ctx.db, review.competitionId);
        if (!current) throw new NotFoundError('Competition not found');
        const next = applyCorrection(current.input, correction.field, correction.proposedValue);
        const changed = diffFields(current.input, next);
        const provenance = { ...current.competition.provenance };
        for (const f of changed) provenance[f] = 'user_corrected';
        await ctx.db.transaction((tx) => replaceCompetition(tx, review.competitionId!, next, { provenance }));
        await recomputeMatches(ctx.db, ctx.today(), { competitionId: review.competitionId });
        const important = changed.filter((f) => IMPORTANT.has(f));
        if (important.length) await queueUpdateNotifications(ctx, review.competitionId, important);
        await ctx.db.update(fieldCorrections).set({ status: 'applied', resolvedAt: new Date() }).where(eq(fieldCorrections.id, correction.id));
        return close('applied');
      }
      if (action === 'reject' || action === 'dismiss') {
        await ctx.db.update(fieldCorrections).set({ status: 'rejected', resolvedAt: new Date() }).where(eq(fieldCorrections.id, correction.id));
        return close('rejected', 'dismissed');
      }
      throw new BadRequestError('Use apply or reject');
    }
  }
}

export async function listReviews(ctx: AppContext, status: 'open' | 'resolved' | 'dismissed' = 'open') {
  const rows = await ctx.db.select().from(adminReviews).where(eq(adminReviews.status, status)).orderBy(desc(adminReviews.createdAt)).limit(200);
  const ids = [...new Set(rows.flatMap((r) => [r.competitionId, r.candidateCompetitionId]).filter((x): x is string => !!x))];
  const comps = ids.length
    ? await ctx.db.select({ id: competitions.id, title: competitions.title, status: competitions.status, city: competitions.city, finaleDate: competitions.finaleDate, confidence: competitions.confidence, posterAssetId: competitions.posterAssetId }).from(competitions).where(inArray(competitions.id, ids))
    : [];
  const byId = new Map(comps.map((c) => [c.id, c]));
  return rows.map((r) => ({
    ...r,
    competition: r.competitionId ? (byId.get(r.competitionId) ?? null) : null,
    candidate: r.candidateCompetitionId ? (byId.get(r.candidateCompetitionId) ?? null) : null,
  }));
}
