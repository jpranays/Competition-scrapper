import { and, asc, desc, eq, gte, inArray, lte, or, sql, type SQL } from 'drizzle-orm';
import type {
  CompetitionStatus,
  CompetitionType,
  DashboardStats,
  EventMode,
  MatchReason,
  MatchResult,
  ParticipationStatus,
  VerificationStatus,
  OpportunityCard,
  OpportunityDetail,
  OpportunityQuery,
  Paginated,
  SingingStyle,
  SourcePlatform,
} from '@surtaal/shared';
import type { Db } from '../../db/client';
import {
  applicationEvents,
  competitionCategories,
  competitionEligibility,
  competitionRegistrations,
  competitionRounds,
  competitionSources,
  competitions,
  organizers,
  sourceAnnouncements,
  userCompetitions,
  userMatches,
} from '../../db/schema';
import { assetUrl } from '../assets';

const NEW_DAYS = 7;
const CLOSING_SOON_DAYS = 7;

function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function matchLabel(score: number): MatchResult['label'] {
  return score >= 80 ? 'Excellent match' : score >= 60 ? 'Good match' : score >= 40 ? 'Possible match' : 'Low match';
}

const stylesSql = sql<SingingStyle[]>`coalesce((select array_agg(${competitionCategories.categorySlug} order by ${competitionCategories.categorySlug}) from ${competitionCategories} where ${competitionCategories.competitionId} = ${competitions.id}), '{}')`;
/** The main source, preferring one with a link: a typed-in poster has none. */
export const primarySourceSql = sql<{ url: string | null; platform: SourcePlatform } | null>`(select json_build_object('url', ${sourceAnnouncements.url}, 'platform', ${sourceAnnouncements.platform}) from ${competitionSources} join ${sourceAnnouncements} on ${sourceAnnouncements.id} = ${competitionSources.announcementId} where ${competitionSources.competitionId} = ${competitions.id} order by (${sourceAnnouncements.url} is null), ${competitionSources.isPrimary} desc, ${competitionSources.linkedAt} limit 1)`;

function cardColumns(_userId: string) {
  return {
    id: competitions.id,
    slug: competitions.slug,
    title: competitions.title,
    organizerName: organizers.name,
    city: competitions.city,
    state: competitions.state,
    mode: competitions.mode,
    competitionType: competitions.competitionType,
    deadline: competitionRegistrations.deadline,
    finaleDate: competitions.finaleDate,
    feeInr: competitionRegistrations.feeInr,
    totalPrizeInr: competitions.totalPrizeInr,
    prizeText: competitions.prizeText,
    posterAssetId: competitions.posterAssetId,
    verificationStatus: competitions.verificationStatus,
    status: competitions.status,
    confidence: competitions.confidence,
    firstDiscoveredAt: competitions.firstDiscoveredAt,
    styles: stylesSql,
    primarySource: primarySourceSql,
    matchScore: userMatches.score,
    matchEligibility: userMatches.eligibility,
    matchReasons: userMatches.reasons,
    saved: userCompetitions.saved,
    hidden: userCompetitions.hidden,
    trackStatus: userCompetitions.status,
  };
}

interface CardRow {
  id: string;
  slug: string;
  title: string;
  organizerName: string | null;
  city: string | null;
  state: string | null;
  mode: EventMode | null;
  competitionType: CompetitionType | null;
  deadline: string | null;
  finaleDate: string | null;
  feeInr: number | null;
  totalPrizeInr: number | null;
  prizeText: string | null;
  posterAssetId: string | null;
  verificationStatus: VerificationStatus;
  status: CompetitionStatus;
  confidence: number | null;
  firstDiscoveredAt: Date;
  styles: SingingStyle[] | null;
  primarySource: { url: string | null; platform: SourcePlatform } | null;
  matchScore: number | null;
  matchEligibility: MatchResult['eligibility'] | null;
  matchReasons: MatchReason[] | null;
  saved: boolean | null;
  hidden: boolean | null;
  trackStatus: ParticipationStatus | null;
}

function toCard(r: CardRow, today: string, now: Date): OpportunityCard {
  const deadline = r.deadline ?? null;
  const registrationOpen = deadline ? deadline >= today : r.finaleDate && r.finaleDate < today ? false : null;
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    organizerName: r.organizerName ?? null,
    city: r.city,
    state: r.state,
    mode: r.mode,
    styles: r.styles ?? [],
    competitionType: r.competitionType,
    registrationDeadline: deadline,
    finaleDate: r.finaleDate,
    feeInr: r.feeInr ?? null,
    totalPrizeInr: r.totalPrizeInr,
    prizeText: r.prizeText,
    posterUrl: assetUrl(r.posterAssetId),
    verificationStatus: r.verificationStatus,
    status: r.status,
    confidence: r.confidence,
    primarySourceUrl: r.primarySource?.url ?? null,
    primarySourcePlatform: r.primarySource?.platform ?? null,
    firstDiscoveredAt: r.firstDiscoveredAt.toISOString(),
    isNew: now.getTime() - r.firstDiscoveredAt.getTime() < NEW_DAYS * 86_400_000,
    match:
      r.matchScore === null || r.matchScore === undefined
        ? null
        : { score: r.matchScore, label: matchLabel(r.matchScore), eligibility: r.matchEligibility ?? 'unknown', registrationOpen, reasons: r.matchReasons ?? [] },
    tracking: r.trackStatus ? { saved: !!r.saved, hidden: !!r.hidden, status: r.trackStatus } : null,
  };
}

export async function listOpportunities(db: Db, userId: string, q: OpportunityQuery, today: string, now: Date, opts: { includeUnderReview?: boolean } = {}): Promise<Paginated<OpportunityCard>> {
  const where: (SQL | undefined)[] = [];
  const visible = opts.includeUnderReview ? ['discovered', 'verified', 'under_review', 'expired'] : ['discovered', 'verified', 'expired'];
  where.push(inArray(competitions.status, visible as never));

  const tracked = q.view === 'saved' || q.view === 'tracking' || q.view === 'hidden';
  if (!q.includeClosed && !tracked) {
    where.push(sql`${competitions.status} <> 'expired'`);
    where.push(sql`(${competitionRegistrations.deadline} is null or ${competitionRegistrations.deadline} >= ${today})`);
    where.push(sql`(${competitionRegistrations.deadline} is not null or ${competitions.finaleDate} is null or ${competitions.finaleDate} >= ${today})`);
  }
  if (q.view !== 'hidden') where.push(sql`coalesce(${userCompetitions.hidden}, false) = false`);

  switch (q.view) {
    case 'relevant':
      where.push(gte(userMatches.score, 60), sql`${userMatches.eligibility} <> 'ineligible'`);
      break;
    case 'new':
      where.push(gte(competitions.firstDiscoveredAt, new Date(now.getTime() - NEW_DAYS * 86_400_000)));
      break;
    case 'closing_soon':
      where.push(gte(competitionRegistrations.deadline, today), lte(competitionRegistrations.deadline, addDays(today, CLOSING_SOON_DAYS)));
      break;
    case 'saved':
      where.push(eq(userCompetitions.saved, true));
      break;
    case 'tracking':
      where.push(or(eq(userCompetitions.saved, true), sql`${userCompetitions.status} <> 'none'`));
      break;
    case 'hidden':
      where.push(eq(userCompetitions.hidden, true));
      break;
  }

  if (q.q) {
    const like = `%${q.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    where.push(
      sql`(${competitions.searchVector} @@ websearch_to_tsquery('simple', ${q.q}) or ${competitions.title} ilike ${like} or ${organizers.name} ilike ${like} or ${competitions.city} ilike ${like})`,
    );
  }
  if (q.cities.length) where.push(sql`lower(${competitions.city}) in (${sql.join(q.cities.map((c) => sql`${c.toLowerCase()}`), sql`, `)})`);
  if (q.states.length) where.push(sql`lower(${competitions.state}) in (${sql.join(q.states.map((c) => sql`${c.toLowerCase()}`), sql`, `)})`);
  if (q.styles.length) where.push(sql`exists (select 1 from ${competitionCategories} cc where cc.competition_id = ${competitions.id} and cc.category_slug in (${sql.join(q.styles.map((s) => sql`${s}`), sql`, `)}))`);
  if (q.modes.length) {
    const modes = new Set<string>(q.modes);
    if (modes.has('online') || modes.has('offline')) modes.add('hybrid');
    where.push(inArray(competitions.mode, [...modes] as never));
  }
  if (q.fee === 'free') where.push(eq(competitionRegistrations.feeInr, 0));
  if (q.fee === 'paid') where.push(sql`${competitionRegistrations.feeInr} > 0`);
  if (q.minPrize !== undefined) where.push(gte(competitions.totalPrizeInr, q.minPrize));
  if (q.deadlineWithinDays !== undefined) where.push(gte(competitionRegistrations.deadline, today), lte(competitionRegistrations.deadline, addDays(today, q.deadlineWithinDays)));
  if (q.verification === 'verified') where.push(eq(competitions.verificationStatus, 'verified'));
  if (q.verification === 'unverified') where.push(sql`${competitions.verificationStatus} <> 'verified'`);
  if (q.eligibleOnly) where.push(sql`coalesce(${userMatches.eligibility}, 'unknown') <> 'ineligible'`);

  const order =
    q.sort === 'deadline'
      ? [sql`${competitionRegistrations.deadline} asc nulls last`, desc(competitions.firstDiscoveredAt)]
      : q.sort === 'newest'
        ? [desc(competitions.firstDiscoveredAt)]
        : q.sort === 'prize'
          ? [sql`${competitions.totalPrizeInr} desc nulls last`, sql`${competitionRegistrations.deadline} asc nulls last`]
          : [sql`${userMatches.score} desc nulls last`, sql`${competitionRegistrations.deadline} asc nulls last`, desc(competitions.firstDiscoveredAt)];

  const base = () =>
    db
      .select(cardColumns(userId))
      .from(competitions)
      .leftJoin(organizers, eq(organizers.id, competitions.organizerId))
      .leftJoin(competitionRegistrations, eq(competitionRegistrations.competitionId, competitions.id))
      .leftJoin(userMatches, and(eq(userMatches.competitionId, competitions.id), eq(userMatches.userId, userId)))
      .leftJoin(userCompetitions, and(eq(userCompetitions.competitionId, competitions.id), eq(userCompetitions.userId, userId)))
      .where(and(...where));

  const [rows, totalRows] = await Promise.all([
    base()
      .orderBy(...order)
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(competitions)
      .leftJoin(organizers, eq(organizers.id, competitions.organizerId))
      .leftJoin(competitionRegistrations, eq(competitionRegistrations.competitionId, competitions.id))
      .leftJoin(userMatches, and(eq(userMatches.competitionId, competitions.id), eq(userMatches.userId, userId)))
      .leftJoin(userCompetitions, and(eq(userCompetitions.competitionId, competitions.id), eq(userCompetitions.userId, userId)))
      .where(and(...where)),
  ]);
  return { items: rows.map((r) => toCard(r, today, now)), page: q.page, pageSize: q.pageSize, total: totalRows[0]?.n ?? 0 };
}

export async function getOpportunityDetail(db: Db, userId: string, idOrSlug: string, today: string, now: Date): Promise<OpportunityDetail | null> {
  const isUuid = /^[0-9a-f-]{36}$/i.test(idOrSlug);
  const [row] = await db
    .select({
      ...cardColumns(userId),
      description: competitions.description,
      venue: competitions.venue,
      languages: competitions.languages,
      finaleVenue: competitions.finaleVenue,
      certificates: competitions.certificates,
      benefits: competitions.benefits,
      provenance: competitions.provenance,
      originalText: competitions.originalText,
      lastExtractedAt: competitions.lastExtractedAt,
      mergedIntoId: competitions.mergedIntoId,
      reg: competitionRegistrations,
      elig: competitionEligibility,
      notes: userCompetitions.notes,
      reminderAt: userCompetitions.reminderAt,
      reminderNote: userCompetitions.reminderNote,
    })
    .from(competitions)
    .leftJoin(organizers, eq(organizers.id, competitions.organizerId))
    .leftJoin(competitionRegistrations, eq(competitionRegistrations.competitionId, competitions.id))
    .leftJoin(competitionEligibility, eq(competitionEligibility.competitionId, competitions.id))
    .leftJoin(userMatches, and(eq(userMatches.competitionId, competitions.id), eq(userMatches.userId, userId)))
    .leftJoin(userCompetitions, and(eq(userCompetitions.competitionId, competitions.id), eq(userCompetitions.userId, userId)))
    .where(isUuid ? eq(competitions.id, idOrSlug) : eq(competitions.slug, idOrSlug));
  if (!row) return null;

  const [rounds, sources, history] = await Promise.all([
    db.select().from(competitionRounds).where(eq(competitionRounds.competitionId, row.id)).orderBy(sql`${competitionRounds.roundNumber} asc nulls last`, asc(competitionRounds.startDate)),
    db
      .select({ id: sourceAnnouncements.id, platform: sourceAnnouncements.platform, url: sourceAnnouncements.url, title: sourceAnnouncements.title, discoveredAt: sourceAnnouncements.discoveredAt, imageAssetId: sourceAnnouncements.imageAssetId })
      .from(competitionSources)
      .innerJoin(sourceAnnouncements, eq(sourceAnnouncements.id, competitionSources.announcementId))
      .where(eq(competitionSources.competitionId, row.id))
      .orderBy(desc(competitionSources.isPrimary), asc(competitionSources.linkedAt)),
    db
      .select({ status: applicationEvents.status, at: applicationEvents.createdAt, note: applicationEvents.note })
      .from(applicationEvents)
      .where(and(eq(applicationEvents.userId, userId), eq(applicationEvents.competitionId, row.id)))
      .orderBy(asc(applicationEvents.createdAt)),
  ]);

  const card = toCard(row, today, now);
  return {
    ...card,
    description: row.description,
    venue: row.venue,
    languages: row.languages,
    finaleVenue: row.finaleVenue,
    certificates: row.certificates,
    benefits: row.benefits,
    registration: {
      opensOn: row.reg?.opensOn ?? null,
      deadline: row.reg?.deadline ?? null,
      feeInr: row.reg?.feeInr ?? null,
      feeText: row.reg?.feeText ?? null,
      url: row.reg?.url ?? null,
      phones: row.reg?.phones ?? [],
      emails: row.reg?.emails ?? [],
      instructions: row.reg?.instructions ?? null,
    },
    eligibility: {
      minAge: row.elig?.minAge ?? null,
      maxAge: row.elig?.maxAge ?? null,
      genderRestriction: row.elig?.genderRestriction ?? null,
      studentStatus: row.elig?.studentStatus ?? null,
      experienceRequirement: row.elig?.experienceRequirement ?? null,
      participationTypes: row.elig?.participationTypes ?? [],
      otherRestrictions: row.elig?.otherRestrictions ?? [],
    },
    rounds: rounds.map((r) => ({
      id: r.id,
      roundNumber: r.roundNumber,
      name: r.name,
      kind: r.kind,
      mode: r.mode,
      startDate: r.startDate,
      endDate: r.endDate,
      venue: r.venue,
      city: r.city,
      onlinePlatform: r.onlinePlatform,
      submissionRequirements: r.submissionRequirements,
      songDuration: r.songDuration,
      notes: r.notes,
    })),
    sources: sources.map((s) => ({ id: s.id, platform: s.platform, url: s.url, title: s.title, discoveredAt: s.discoveredAt.toISOString(), posterUrl: assetUrl(s.imageAssetId) })),
    provenance: row.provenance,
    originalText: row.originalText,
    lastExtractedAt: row.lastExtractedAt?.toISOString() ?? null,
    trackingDetail: row.trackStatus
      ? { notes: row.notes ?? null, reminderAt: row.reminderAt?.toISOString() ?? null, reminderNote: row.reminderNote ?? null, history: history.map((h) => ({ status: h.status, at: h.at.toISOString(), note: h.note })) }
      : null,
  };
}

export async function dashboardStats(db: Db, userId: string, today: string, now: Date): Promise<DashboardStats> {
  const soon = addDays(today, CLOSING_SOON_DAYS);
  const newSince = new Date(now.getTime() - NEW_DAYS * 86_400_000).toISOString();
  const auditionHorizon = addDays(today, 30);
  const result = await db.execute<Record<keyof DashboardStats, number>>(sql`
    with open_comps as (
      select c.id, c.first_discovered_at, r.deadline
      from ${competitions} c
      left join ${competitionRegistrations} r on r.competition_id = c.id
      left join ${userCompetitions} uc on uc.competition_id = c.id and uc.user_id = ${userId}
      where c.status in ('discovered','verified')
        and coalesce(uc.hidden, false) = false
        and (r.deadline is null or r.deadline >= ${today})
        and (r.deadline is not null or c.finale_date is null or c.finale_date >= ${today})
    )
    select
      (select count(*)::int from open_comps) as "totalOpportunities",
      (select count(*)::int from open_comps where first_discovered_at >= ${newSince}::timestamptz) as "newThisWeek",
      (select count(*)::int from open_comps o join ${userMatches} m on m.competition_id = o.id and m.user_id = ${userId} where m.score >= 60 and m.eligibility <> 'ineligible') as "relevant",
      (select count(*)::int from open_comps where deadline between ${today} and ${soon}) as "closingSoon",
      (select count(distinct rd.competition_id)::int from ${competitionRounds} rd join ${userCompetitions} uc on uc.competition_id = rd.competition_id and uc.user_id = ${userId}
         where (uc.saved or uc.status <> 'none') and rd.start_date between ${today} and ${auditionHorizon}) as "upcomingAuditions",
      (select count(*)::int from ${userCompetitions} where user_id = ${userId} and status in ('applied','audition_scheduled','shortlisted','won')) as "applied",
      (select count(*)::int from ${userCompetitions} where user_id = ${userId} and saved) as "saved"
  `);
  return result.rows[0]!;
}
