import crypto from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import {
  competitionInputSchema,
  type CompetitionInput,
  type CompetitionStatus,
  type Extraction,
  type FieldProvenance,
  type VerificationStatus,
} from '@surtaal/shared';
import type { DbOrTx } from '../../db/client';
import {
  competitionCategories,
  competitionEligibility,
  competitionRegistrations,
  competitionRounds,
  competitions,
  organizers,
} from '../../db/schema';
import { normalizeEmail, normalizeOrganizer, normalizePhone, normalizeTitle, slugify, uniq } from '../../lib/normalize';

/* Extraction → CompetitionInput ------------------------------------------------ */

const validUrl = (u: string | null) => {
  if (!u) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
};

export function extractionToInput(ex: Extraction, sourceUrl?: string | null): CompetitionInput {
  const rounds = ex.rounds.map((r, i) => ({
    roundNumber: r.round_number ?? i + 1,
    name: r.name,
    kind: r.kind,
    mode: r.mode,
    startDate: r.start_date,
    endDate: r.end_date,
    venue: r.venue,
    city: r.city,
    onlinePlatform: r.online_platform,
    submissionRequirements: r.submission_requirements,
    songDuration: r.song_duration,
    notes: r.notes,
  }));
  // A finale with a date becomes an explicit final round for the schedule view.
  if (ex.final_event.date && !rounds.some((r) => r.kind === 'final')) {
    rounds.push({
      roundNumber: rounds.length + 1,
      name: 'Grand finale',
      kind: 'final',
      mode: 'offline',
      startDate: ex.final_event.date,
      endDate: ex.final_event.date,
      venue: ex.final_event.venue,
      city: ex.final_event.city,
      onlinePlatform: null,
      submissionRequirements: null,
      songDuration: null,
      notes: null,
    });
  }
  const input: CompetitionInput = {
    title: (ex.title ?? 'Untitled singing opportunity').slice(0, 300),
    organizerName: ex.organizer?.slice(0, 200) ?? null,
    description: ex.description,
    competitionType: ex.competition_type,
    styles: uniq(ex.styles),
    languages: uniq(ex.languages).slice(0, 20),
    mode: ex.location.mode,
    city: ex.location.city,
    state: ex.location.state,
    venue: ex.location.venue,
    finaleDate: ex.final_event.date,
    finaleVenue: ex.final_event.venue,
    totalPrizeInr: ex.prizes.total_prize_inr,
    prizeText: ex.prizes.prize_text,
    certificates: ex.prizes.certificates,
    benefits: ex.prizes.benefits.slice(0, 20),
    registration: {
      opensOn: ex.registration.opens_on,
      deadline: ex.registration.deadline,
      feeInr: ex.registration.fee_inr,
      feeText: ex.registration.fee_text,
      url: validUrl(ex.registration.url),
      phones: uniq(ex.registration.phones.map(normalizePhone).filter((p): p is string => !!p)).slice(0, 10),
      emails: uniq(ex.registration.emails.map(normalizeEmail).filter((e): e is string => !!e)).slice(0, 10),
      instructions: ex.registration.instructions,
    },
    eligibility: {
      minAge: ex.eligibility.min_age,
      maxAge: ex.eligibility.max_age,
      genderRestriction: ex.eligibility.gender_restriction,
      studentStatus: ex.eligibility.student_status,
      experienceRequirement: ex.eligibility.experience_requirement,
      participationTypes: uniq(ex.eligibility.participation_types),
      otherRestrictions: ex.eligibility.other_restrictions.slice(0, 20),
    },
    rounds: rounds.slice(0, 20),
    sourceUrl: validUrl(sourceUrl ?? null),
  };
  return competitionInputSchema.parse(input);
}

/** Map extraction-path provenance to competition field names. */
export function mapProvenance(p: Record<string, FieldProvenance>): Record<string, FieldProvenance> {
  const map: Record<string, string> = {
    title: 'title',
    organizer: 'organizer',
    'registration.deadline': 'registrationDeadline',
    'registration.opens_on': 'registrationOpensOn',
    'registration.url': 'registrationUrl',
    'registration.fee_inr': 'feeInr',
    'registration.phones': 'contactPhones',
    'registration.emails': 'contactEmails',
    'prizes.total_prize_inr': 'totalPrizeInr',
    'final_event.date': 'finaleDate',
    'eligibility.age': 'age',
    'location.city': 'city',
  };
  const out: Record<string, FieldProvenance> = {};
  for (const [k, v] of Object.entries(p)) {
    if (map[k]) out[map[k]] = v;
    else if (k.startsWith('rounds.')) out.rounds = out.rounds === 'inferred' || v === 'inferred' ? 'inferred' : 'stated';
  }
  return out;
}

/* Organisers ------------------------------------------------------------------ */

export async function upsertOrganizer(tx: DbOrTx, name: string | null, contacts: { phones: string[]; emails: string[] }): Promise<string | null> {
  if (!name?.trim()) return null;
  const normalized = normalizeOrganizer(name) || name.trim().toLowerCase();
  const existing = await tx.query.organizers.findFirst({ where: eq(organizers.normalizedName, normalized) });
  if (existing) {
    const phones = uniq([...existing.phones, ...contacts.phones]).slice(0, 20);
    const emails = uniq([...existing.emails, ...contacts.emails]).slice(0, 20);
    if (phones.length !== existing.phones.length || emails.length !== existing.emails.length) {
      await tx.update(organizers).set({ phones, emails }).where(eq(organizers.id, existing.id));
    }
    return existing.id;
  }
  const [row] = await tx.insert(organizers).values({ name: name.trim(), normalizedName: normalized, phones: contacts.phones, emails: contacts.emails }).returning({ id: organizers.id });
  return row!.id;
}

/* Create / replace ------------------------------------------------------------ */

export interface CompetitionMeta {
  status?: CompetitionStatus;
  verificationStatus?: VerificationStatus;
  provenance?: Record<string, FieldProvenance>;
  confidence?: number | null;
  originalText?: string | null;
  posterAssetId?: string | null;
  posterHash?: string | null;
  embedding?: number[] | null;
  extractedAt?: Date | null;
}

async function uniqueSlug(tx: DbOrTx, title: string): Promise<string> {
  const base = slugify(title);
  const taken = await tx.select({ slug: competitions.slug }).from(competitions).where(sql`${competitions.slug} = ${base} or ${competitions.slug} like ${`${base}-%`}`);
  if (!taken.some((t) => t.slug === base)) return base;
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

async function writeChildren(tx: DbOrTx, id: string, input: CompetitionInput) {
  await tx.delete(competitionCategories).where(eq(competitionCategories.competitionId, id));
  if (input.styles.length) await tx.insert(competitionCategories).values(input.styles.map((s) => ({ competitionId: id, categorySlug: s })));

  const elig = {
    minAge: input.eligibility.minAge,
    maxAge: input.eligibility.maxAge,
    genderRestriction: input.eligibility.genderRestriction,
    studentStatus: input.eligibility.studentStatus,
    experienceRequirement: input.eligibility.experienceRequirement,
    participationTypes: input.eligibility.participationTypes,
    otherRestrictions: input.eligibility.otherRestrictions,
  };
  await tx.insert(competitionEligibility).values({ competitionId: id, ...elig }).onConflictDoUpdate({ target: competitionEligibility.competitionId, set: elig });

  const reg = {
    opensOn: input.registration.opensOn,
    deadline: input.registration.deadline,
    feeInr: input.registration.feeInr === null ? null : Math.round(input.registration.feeInr),
    feeText: input.registration.feeText,
    url: input.registration.url,
    phones: input.registration.phones,
    emails: input.registration.emails,
    instructions: input.registration.instructions,
  };
  await tx.insert(competitionRegistrations).values({ competitionId: id, ...reg }).onConflictDoUpdate({ target: competitionRegistrations.competitionId, set: reg });

  await tx.delete(competitionRounds).where(eq(competitionRounds.competitionId, id));
  if (input.rounds.length) {
    await tx.insert(competitionRounds).values(
      input.rounds.map((r) => ({
        competitionId: id,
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
    );
  }
}

function coreValues(input: CompetitionInput, organizerId: string | null) {
  return {
    title: input.title,
    normalizedTitle: normalizeTitle(input.title),
    organizerId,
    description: input.description,
    competitionType: input.competitionType,
    languages: input.languages,
    mode: input.mode,
    city: input.city,
    state: input.state,
    venue: input.venue,
    finaleDate: input.finaleDate,
    finaleVenue: input.finaleVenue,
    totalPrizeInr: input.totalPrizeInr === null ? null : Math.round(input.totalPrizeInr),
    prizeText: input.prizeText,
    certificates: input.certificates,
    benefits: input.benefits,
  };
}

export async function createCompetition(tx: DbOrTx, input: CompetitionInput, meta: CompetitionMeta = {}): Promise<string> {
  const organizerId = await upsertOrganizer(tx, input.organizerName, { phones: input.registration.phones, emails: input.registration.emails });
  const [row] = await tx
    .insert(competitions)
    .values({
      ...coreValues(input, organizerId),
      slug: await uniqueSlug(tx, input.title),
      status: meta.status ?? input.status ?? 'discovered',
      verificationStatus: meta.verificationStatus ?? input.verificationStatus ?? 'needs_verification',
      provenance: meta.provenance ?? {},
      confidence: meta.confidence ?? null,
      originalText: meta.originalText ?? null,
      posterAssetId: meta.posterAssetId ?? null,
      posterHash: meta.posterHash ?? null,
      embedding: meta.embedding ?? null,
      lastExtractedAt: meta.extractedAt ?? null,
    })
    .returning({ id: competitions.id });
  await writeChildren(tx, row!.id, input);
  return row!.id;
}

export async function replaceCompetition(tx: DbOrTx, id: string, input: CompetitionInput, meta: CompetitionMeta = {}): Promise<void> {
  const organizerId = await upsertOrganizer(tx, input.organizerName, { phones: input.registration.phones, emails: input.registration.emails });
  await tx
    .update(competitions)
    .set({
      ...coreValues(input, organizerId),
      ...(meta.status || input.status ? { status: meta.status ?? input.status } : {}),
      ...(meta.verificationStatus || input.verificationStatus ? { verificationStatus: meta.verificationStatus ?? input.verificationStatus } : {}),
      ...(meta.provenance ? { provenance: meta.provenance } : {}),
      ...(meta.confidence !== undefined ? { confidence: meta.confidence } : {}),
      ...(meta.originalText !== undefined ? { originalText: meta.originalText } : {}),
      ...(meta.posterAssetId !== undefined ? { posterAssetId: meta.posterAssetId } : {}),
      ...(meta.posterHash !== undefined ? { posterHash: meta.posterHash } : {}),
      ...(meta.embedding !== undefined ? { embedding: meta.embedding } : {}),
      ...(meta.extractedAt !== undefined ? { lastExtractedAt: meta.extractedAt } : {}),
      lastSeenAt: new Date(),
    })
    .where(eq(competitions.id, id));
  await writeChildren(tx, id, input);
}

/** Rebuild the editable input of a stored competition. */
export async function loadCompetitionInput(tx: DbOrTx, id: string) {
  const c = await tx.query.competitions.findFirst({ where: eq(competitions.id, id) });
  if (!c) return null;
  const [org, reg, elig, rounds, cats] = await Promise.all([
    c.organizerId ? tx.query.organizers.findFirst({ where: eq(organizers.id, c.organizerId) }) : null,
    tx.query.competitionRegistrations.findFirst({ where: eq(competitionRegistrations.competitionId, id) }),
    tx.query.competitionEligibility.findFirst({ where: eq(competitionEligibility.competitionId, id) }),
    tx.select().from(competitionRounds).where(eq(competitionRounds.competitionId, id)).orderBy(competitionRounds.roundNumber, competitionRounds.startDate),
    tx.select().from(competitionCategories).where(and(eq(competitionCategories.competitionId, id))),
  ]);
  const input: CompetitionInput = {
    title: c.title,
    organizerName: org?.name ?? null,
    description: c.description,
    competitionType: c.competitionType,
    styles: cats.map((x) => x.categorySlug),
    languages: c.languages,
    mode: c.mode,
    city: c.city,
    state: c.state,
    venue: c.venue,
    finaleDate: c.finaleDate,
    finaleVenue: c.finaleVenue,
    totalPrizeInr: c.totalPrizeInr,
    prizeText: c.prizeText,
    certificates: c.certificates,
    benefits: c.benefits,
    registration: {
      opensOn: reg?.opensOn ?? null,
      deadline: reg?.deadline ?? null,
      feeInr: reg?.feeInr ?? null,
      feeText: reg?.feeText ?? null,
      url: reg?.url ?? null,
      phones: reg?.phones ?? [],
      emails: reg?.emails ?? [],
      instructions: reg?.instructions ?? null,
    },
    eligibility: {
      minAge: elig?.minAge ?? null,
      maxAge: elig?.maxAge ?? null,
      genderRestriction: elig?.genderRestriction ?? null,
      studentStatus: elig?.studentStatus ?? null,
      experienceRequirement: elig?.experienceRequirement ?? null,
      participationTypes: elig?.participationTypes ?? [],
      otherRestrictions: elig?.otherRestrictions ?? [],
    },
    rounds: rounds.map((r) => ({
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
  };
  return { input, competition: c };
}

/* Merge ------------------------------------------------------------------------ */

/** Fields whose change is worth telling people who saved the competition about. */
const IMPORTANT = ['registrationDeadline', 'finaleDate', 'venue', 'registrationUrl', 'mode', 'rounds'] as const;

/**
 * Fill gaps in an existing competition from a newly discovered announcement.
 * Existing values win unless they were only "inferred" and the new value is "stated".
 * Values verified or corrected by people are never overwritten.
 */
export function mergeInputs(
  existing: CompetitionInput,
  incoming: CompetitionInput,
  existingProv: Record<string, FieldProvenance>,
  incomingProv: Record<string, FieldProvenance>,
): {
  merged: CompetitionInput;
  provenance: Record<string, FieldProvenance>;
  changes: string[];
  importantChanges: string[];
  conflicts: MergeConflict[];
} {
  const merged: CompetitionInput = structuredClone(existing);
  const provenance = { ...existingProv };
  const changes: string[] = [];
  const locked = (f: string) => existingProv[f] === 'admin_verified' || existingProv[f] === 'user_corrected';
  const canReplace = (f: string) => !locked(f) && existingProv[f] === 'inferred' && incomingProv[f] === 'stated';

  const take = <T>(field: string, cur: T | null, next: T | null, set: (v: T) => void) => {
    if (next === null || next === undefined) return;
    if (cur === null || cur === undefined || (Array.isArray(cur) && cur.length === 0)) {
      set(next);
      if (incomingProv[field]) provenance[field] = incomingProv[field]!;
      changes.push(field);
    } else if (JSON.stringify(cur) !== JSON.stringify(next) && canReplace(field)) {
      set(next);
      provenance[field] = 'stated';
      changes.push(field);
    }
  };

  take('organizer', existing.organizerName, incoming.organizerName, (v) => (merged.organizerName = v));
  take('description', existing.description, incoming.description, (v) => (merged.description = v));
  take('competitionType', existing.competitionType, incoming.competitionType, (v) => (merged.competitionType = v));
  take('mode', existing.mode, incoming.mode, (v) => (merged.mode = v));
  take('city', existing.city, incoming.city, (v) => (merged.city = v));
  take('state', existing.state, incoming.state, (v) => (merged.state = v));
  take('venue', existing.venue, incoming.venue, (v) => (merged.venue = v));
  take('finaleDate', existing.finaleDate, incoming.finaleDate, (v) => (merged.finaleDate = v));
  take('finaleVenue', existing.finaleVenue, incoming.finaleVenue, (v) => (merged.finaleVenue = v));
  take('totalPrizeInr', existing.totalPrizeInr, incoming.totalPrizeInr, (v) => (merged.totalPrizeInr = v));
  take('prizeText', existing.prizeText, incoming.prizeText, (v) => (merged.prizeText = v));
  take('certificates', existing.certificates, incoming.certificates, (v) => (merged.certificates = v));
  take('registrationOpensOn', existing.registration.opensOn, incoming.registration.opensOn, (v) => (merged.registration.opensOn = v));
  take('registrationDeadline', existing.registration.deadline, incoming.registration.deadline, (v) => (merged.registration.deadline = v));
  take('feeInr', existing.registration.feeInr, incoming.registration.feeInr, (v) => (merged.registration.feeInr = v));
  take('feeText', existing.registration.feeText, incoming.registration.feeText, (v) => (merged.registration.feeText = v));
  take('registrationUrl', existing.registration.url, incoming.registration.url, (v) => (merged.registration.url = v));
  take('instructions', existing.registration.instructions, incoming.registration.instructions, (v) => (merged.registration.instructions = v));
  take('minAge', existing.eligibility.minAge, incoming.eligibility.minAge, (v) => (merged.eligibility.minAge = v));
  take('maxAge', existing.eligibility.maxAge, incoming.eligibility.maxAge, (v) => (merged.eligibility.maxAge = v));
  take('genderRestriction', existing.eligibility.genderRestriction, incoming.eligibility.genderRestriction, (v) => (merged.eligibility.genderRestriction = v));
  take('studentStatus', existing.eligibility.studentStatus, incoming.eligibility.studentStatus, (v) => (merged.eligibility.studentStatus = v));
  take('rounds', existing.rounds.length ? existing.rounds : null, incoming.rounds.length ? incoming.rounds : null, (v) => (merged.rounds = v));

  // Set-like fields are unioned.
  const union = (field: string, a: string[], b: string[], set: (v: string[]) => void, max = 20) => {
    const u = uniq([...a, ...b]).slice(0, max);
    if (u.length !== a.length) {
      set(u);
      changes.push(field);
    }
  };
  union('contactPhones', existing.registration.phones, incoming.registration.phones, (v) => (merged.registration.phones = v), 10);
  union('contactEmails', existing.registration.emails, incoming.registration.emails, (v) => (merged.registration.emails = v), 10);
  union('styles', existing.styles, incoming.styles, (v) => (merged.styles = v as CompetitionInput['styles']));
  union('languages', existing.languages, incoming.languages, (v) => (merged.languages = v));
  union('benefits', existing.benefits, incoming.benefits, (v) => (merged.benefits = v));
  union('participationTypes', existing.eligibility.participationTypes, incoming.eligibility.participationTypes, (v) => (merged.eligibility.participationTypes = v as CompetitionInput['eligibility']['participationTypes']));

  // Facts both sources state but disagree on (and that were not replaced above) need a human.
  const conflicts: MergeConflict[] = [];
  const conflict = (field: string, label: string, a: unknown, b: unknown, fmt: (v: never) => string = String) => {
    if (a === null || a === undefined || b === null || b === undefined || a === b) return;
    if (changes.includes(field) || incomingProv[field] === 'inferred') return;
    conflicts.push({ field, label, existing: fmt(a as never), incoming: fmt(b as never) });
  };
  const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
  conflict('totalPrizeInr', 'prize pool', existing.totalPrizeInr, incoming.totalPrizeInr, inr);
  conflict('registrationDeadline', 'registration deadline', existing.registration.deadline, incoming.registration.deadline);
  conflict('finaleDate', 'finale date', existing.finaleDate, incoming.finaleDate);
  conflict('feeInr', 'entry fee', existing.registration.feeInr, incoming.registration.feeInr, inr);
  conflict('age', 'age limits', ageText(existing), ageText(incoming));

  const importantChanges = changes.filter((c) => (IMPORTANT as readonly string[]).includes(c) && !isGapFill(c, existing));
  return { merged, provenance, changes, importantChanges, conflicts };
}

export interface MergeConflict {
  field: string;
  label: string;
  existing: string;
  incoming: string;
}

function ageText(i: CompetitionInput): string | null {
  const { minAge, maxAge } = i.eligibility;
  return minAge === null && maxAge === null ? null : `${minAge ?? '?'}–${maxAge ?? '?'}`;
}

/** A change only counts as an "update" for subscribers if the old value existed. */
function isGapFill(field: string, existing: CompetitionInput): boolean {
  switch (field) {
    case 'registrationDeadline':
      return existing.registration.deadline === null;
    case 'finaleDate':
      return existing.finaleDate === null;
    case 'venue':
      return existing.venue === null;
    case 'registrationUrl':
      return false; // a newly available registration link is always worth telling people about
    case 'mode':
      return existing.mode === null;
    case 'rounds':
      return existing.rounds.length === 0;
    default:
      return true;
  }
}
