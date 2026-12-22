import { and, eq, inArray, isNull, notInArray, or, sql } from 'drizzle-orm';
import type { DbOrTx } from '../db/client';
import {
  competitionCategories,
  competitionEligibility,
  competitionRegistrations,
  competitions,
  userMatches,
  userPreferences,
  userProfiles,
  users,
} from '../db/schema';
import { computeMatch, DEFAULT_PREFERENCES, type MatchCompetition, type MatchPreferences, type MatchProfile } from './matching';

/** Statuses that appear in users' feeds. */
export const VISIBLE_STATUSES = ['discovered', 'verified'] as const;
const INACTIVE = ['rejected', 'merged'] as const;

async function loadMatchCompetitions(db: DbOrTx, ids?: string[]): Promise<(MatchCompetition & { id: string })[]> {
  const rows = await db
    .select({
      id: competitions.id,
      mode: competitions.mode,
      city: competitions.city,
      state: competitions.state,
      finaleDate: competitions.finaleDate,
      totalPrizeInr: competitions.totalPrizeInr,
      deadline: competitionRegistrations.deadline,
      feeInr: competitionRegistrations.feeInr,
      minAge: competitionEligibility.minAge,
      maxAge: competitionEligibility.maxAge,
      genderRestriction: competitionEligibility.genderRestriction,
      studentStatus: competitionEligibility.studentStatus,
      participationTypes: competitionEligibility.participationTypes,
      styles: sql<string[]>`coalesce((select array_agg(${competitionCategories.categorySlug}) from ${competitionCategories} where ${competitionCategories.competitionId} = ${competitions.id}), '{}')`,
    })
    .from(competitions)
    .leftJoin(competitionRegistrations, eq(competitionRegistrations.competitionId, competitions.id))
    .leftJoin(competitionEligibility, eq(competitionEligibility.competitionId, competitions.id))
    .where(and(notInArray(competitions.status, [...INACTIVE]), ids ? inArray(competitions.id, ids) : undefined));
  return rows.map((r) => ({
    ...r,
    deadline: r.deadline ?? null,
    feeInr: r.feeInr ?? null,
    minAge: r.minAge ?? null,
    maxAge: r.maxAge ?? null,
    genderRestriction: r.genderRestriction ?? null,
    studentStatus: r.studentStatus ?? null,
    participationTypes: r.participationTypes ?? [],
    styles: (r.styles ?? []) as MatchCompetition['styles'],
  }));
}

async function loadMatchUsers(db: DbOrTx, userId?: string): Promise<{ id: string; profile: MatchProfile; prefs: MatchPreferences }[]> {
  const rows = await db
    .select({ id: users.id, profile: userProfiles, prefs: userPreferences })
    .from(users)
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .leftJoin(userPreferences, eq(userPreferences.userId, users.id))
    .where(and(isNull(users.disabledAt), userId ? eq(users.id, userId) : undefined));
  return rows.map((r) => ({
    id: r.id,
    profile: {
      birthDate: r.profile?.birthDate ?? null,
      city: r.profile?.city ?? null,
      state: r.profile?.state ?? null,
      gender: r.profile?.gender ?? null,
      isStudent: r.profile?.isStudent ?? null,
    },
    prefs: r.prefs
      ? {
          preferredCities: r.prefs.preferredCities,
          preferredStates: r.prefs.preferredStates,
          allIndia: r.prefs.allIndia,
          onlineOnly: r.prefs.onlineOnly,
          includeInternationalOnline: r.prefs.includeInternationalOnline,
          willingToTravel: r.prefs.willingToTravel,
          styles: r.prefs.styles,
          allStyles: r.prefs.allStyles,
          participationTypes: r.prefs.participationTypes,
          feePreference: r.prefs.feePreference,
          minPrizeInr: r.prefs.minPrizeInr,
          auditionMode: r.prefs.auditionMode,
        }
      : DEFAULT_PREFERENCES,
  }));
}

/** Recompute cached match scores. Scope by user, by competition, or everything. */
export async function recomputeMatches(db: DbOrTx, today: string, scope: { userId?: string; competitionId?: string } = {}): Promise<number> {
  const [comps, people] = await Promise.all([
    loadMatchCompetitions(db, scope.competitionId ? [scope.competitionId] : undefined),
    loadMatchUsers(db, scope.userId),
  ]);
  const rows = [];
  for (const u of people) {
    for (const c of comps) {
      const m = computeMatch(u.profile, u.prefs, c, today);
      rows.push({ userId: u.id, competitionId: c.id, score: m.score, eligibility: m.eligibility, reasons: m.reasons, computedAt: new Date() });
    }
  }
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    await db
      .insert(userMatches)
      .values(chunk)
      .onConflictDoUpdate({
        target: [userMatches.userId, userMatches.competitionId],
        set: { score: sql`excluded.score`, eligibility: sql`excluded.eligibility`, reasons: sql`excluded.reasons`, computedAt: sql`excluded.computed_at` },
      });
  }
  return rows.length;
}

export async function deleteMatchesFor(db: DbOrTx, competitionId: string) {
  await db.delete(userMatches).where(or(eq(userMatches.competitionId, competitionId)));
}
