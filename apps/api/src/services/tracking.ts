import { and, eq } from 'drizzle-orm';
import type { CorrectionInput, TrackingUpdateInput } from '@surtaal/shared';
import type { AppContext } from '../context';
import { adminReviews, applicationEvents, competitions, fieldCorrections, notifications, userCompetitions } from '../db/schema';
import { loadCompetitionInput } from './competitions/write';

export class NotFoundError extends Error {}

/** A user's personal participation state for a competition — independent of the global record. */
export async function updateTracking(ctx: AppContext, userId: string, competitionId: string, input: TrackingUpdateInput) {
  const comp = await ctx.db.query.competitions.findFirst({ where: eq(competitions.id, competitionId), columns: { id: true, status: true } });
  if (!comp || comp.status === 'rejected') throw new NotFoundError('Opportunity not found');

  return ctx.db.transaction(async (tx) => {
    const existing = await tx.query.userCompetitions.findFirst({ where: and(eq(userCompetitions.userId, userId), eq(userCompetitions.competitionId, competitionId)) });
    const next = {
      saved: input.saved ?? existing?.saved ?? false,
      hidden: input.hidden ?? existing?.hidden ?? false,
      status: input.status ?? existing?.status ?? 'none',
      notes: input.notes !== undefined ? input.notes : (existing?.notes ?? null),
      reminderAt: input.reminderAt !== undefined ? (input.reminderAt ? new Date(input.reminderAt) : null) : (existing?.reminderAt ?? null),
      reminderNote: input.reminderNote !== undefined ? input.reminderNote : (existing?.reminderNote ?? null),
      savedAt: input.saved === true && !existing?.saved ? new Date() : (existing?.savedAt ?? null),
    };
    // Showing interest or applying implies saving it.
    if (input.status && input.status !== 'none' && input.saved === undefined) next.saved = true;
    if (input.hidden === true) next.saved = false;
    await tx
      .insert(userCompetitions)
      .values({ userId, competitionId, ...next })
      .onConflictDoUpdate({ target: [userCompetitions.userId, userCompetitions.competitionId], set: next });
    if (input.status && input.status !== existing?.status) {
      await tx.insert(applicationEvents).values({ userId, competitionId, status: input.status, note: null });
    }
    if (input.hidden === true) {
      // Stop pending alerts about something the user dismissed.
      await tx
        .update(notifications)
        .set({ status: 'cancelled', lastError: 'hidden by user' })
        .where(and(eq(notifications.userId, userId), eq(notifications.competitionId, competitionId), eq(notifications.status, 'pending')));
    }
    return next;
  });
}

/** Users suggest corrections; admins apply them from the review queue. */
export async function submitCorrection(ctx: AppContext, userId: string, competitionId: string, input: CorrectionInput) {
  const current = await loadCompetitionInput(ctx.db, competitionId);
  if (!current) throw new NotFoundError('Opportunity not found');
  const previous = previousValue(current.input, input.field);
  const [row] = await ctx.db
    .insert(fieldCorrections)
    .values({ competitionId, userId, field: input.field, previousValue: previous as never, proposedValue: input.value, note: input.note ?? null })
    .returning({ id: fieldCorrections.id });
  await ctx.db.insert(adminReviews).values({
    type: 'user_correction',
    competitionId,
    submittedByUserId: userId,
    reasons: [`${input.field}: "${String(previous ?? '—')}" → "${input.value}"`, ...(input.note ? [input.note] : [])],
    payload: { correctionId: row!.id },
  });
  return row!;
}

function previousValue(input: NonNullable<Awaited<ReturnType<typeof loadCompetitionInput>>>['input'], field: CorrectionInput['field']): unknown {
  switch (field) {
    case 'organizer':
      return input.organizerName;
    case 'registrationDeadline':
      return input.registration.deadline;
    case 'registrationOpensOn':
      return input.registration.opensOn;
    case 'registrationUrl':
      return input.registration.url;
    case 'feeInr':
      return input.registration.feeInr;
    case 'minAge':
      return input.eligibility.minAge;
    case 'maxAge':
      return input.eligibility.maxAge;
    case 'contactPhones':
      return input.registration.phones;
    case 'contactEmails':
      return input.registration.emails;
    case 'other':
      return null;
    default:
      return (input as Record<string, unknown>)[field] ?? null;
  }
}
