import { z } from 'zod';
import {
  COMPETITION_STATUSES,
  COMPETITION_TYPES,
  DISCOVERY_FREQUENCIES,
  EVENT_MODES,
  EXPERIENCE_LEVELS,
  GEO_SCOPES,
  PARTICIPATION_STATUSES,
  PARTICIPATION_TYPES,
  SINGING_STYLES,
  VERIFICATION_STATUSES,
  type CompetitionStatus,
  type CompetitionType,
  type EventMode,
  type FieldProvenance,
  type ParticipationStatus,
  type ParticipationType,
  type SingingStyle,
  type SourcePlatform,
  type VerificationStatus,
} from './enums';

const isoDate = z.iso.date();

/* ----------------------------------------------------------------------------
 * Auth & profile
 * ------------------------------------------------------------------------- */

export const registerSchema = z.object({
  email: z.email().max(254).transform((e) => e.toLowerCase().trim()),
  password: z.string().min(10, 'Use at least 10 characters').max(200),
  displayName: z.string().trim().min(1).max(80),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.email().max(254).transform((e) => e.toLowerCase().trim()),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

/** Change sign-in details. The current password is always required. */
export const accountSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password').max(200),
  email: registerSchema.shape.email,
  newPassword: registerSchema.shape.password.nullable(),
});
export type AccountInput = z.infer<typeof accountSchema>;

export const profileSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
  birthDate: isoDate.nullable(),
  city: z.string().trim().max(80).nullable(),
  state: z.string().trim().max(80).nullable(),
  experienceLevel: z.enum(EXPERIENCE_LEVELS).nullable(),
  isStudent: z.boolean().nullable(),
  gender: z.enum(['female', 'male', 'other']).nullable(),
  bio: z.string().trim().max(1000).nullable(),
});
export type ProfileInput = z.infer<typeof profileSchema>;

export const preferencesSchema = z.object({
  preferredCities: z.array(z.string().trim().min(1).max(80)).max(30),
  preferredStates: z.array(z.string().trim().min(1).max(80)).max(36),
  allIndia: z.boolean(),
  onlineOnly: z.boolean(),
  includeInternationalOnline: z.boolean(),
  willingToTravel: z.boolean(),
  styles: z.array(z.enum(SINGING_STYLES)).max(SINGING_STYLES.length),
  allStyles: z.boolean(),
  participationTypes: z.array(z.enum(PARTICIPATION_TYPES)),
  feePreference: z.enum(['any', 'free_only']),
  minPrizeInr: z.number().int().nonnegative().max(1_000_000_000).nullable(),
  auditionMode: z.enum(['any', 'online', 'offline']),
});
export type PreferencesInput = z.infer<typeof preferencesSchema>;

export const notificationPreferencesSchema = z.object({
  telegramEnabled: z.boolean(),
  emailEnabled: z.boolean(),
  notifyNewMatches: z.boolean(),
  minMatchScore: z.number().int().min(0).max(100),
  reminderDays: z.array(z.number().int().min(0).max(60)).max(6),
  auditionDayReminder: z.boolean(),
  remindForStrongMatches: z.boolean(),
  notifyUpdates: z.boolean(),
});
export type NotificationPreferencesInput = z.infer<typeof notificationPreferencesSchema>;

/* ----------------------------------------------------------------------------
 * Opportunity feed
 * ------------------------------------------------------------------------- */

const csv = <T extends z.ZodType<unknown, string>>(item: T) =>
  z
    .union([z.array(z.string()), z.string()])
    .optional()
    .transform((v) => (v === undefined ? [] : Array.isArray(v) ? v : v.split(',')).map((s) => s.trim()).filter(Boolean))
    .pipe(z.array(item));

const boolish = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .optional()
  .transform((v) => v === true || v === 'true' || v === '1');

export const OPPORTUNITY_VIEWS = ['all', 'relevant', 'new', 'closing_soon', 'saved', 'tracking', 'hidden'] as const;
export const OPPORTUNITY_SORTS = ['relevance', 'deadline', 'newest', 'prize'] as const;

export const opportunityQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  view: z.enum(OPPORTUNITY_VIEWS).default('all'),
  sort: z.enum(OPPORTUNITY_SORTS).default('relevance'),
  cities: csv(z.string().max(80)),
  states: csv(z.string().max(80)),
  styles: csv(z.enum(SINGING_STYLES)),
  modes: csv(z.enum(EVENT_MODES)),
  fee: z.enum(['any', 'free', 'paid']).default('any'),
  minPrize: z.coerce.number().int().nonnegative().optional(),
  deadlineWithinDays: z.coerce.number().int().min(0).max(365).optional(),
  verification: z.enum(['any', 'verified', 'unverified']).default('any'),
  eligibleOnly: boolish,
  includeClosed: boolish,
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(20),
});
export type OpportunityQuery = z.infer<typeof opportunityQuerySchema>;
export type OpportunityQueryInput = z.input<typeof opportunityQuerySchema>;

export const trackingUpdateSchema = z
  .object({
    saved: z.boolean().optional(),
    hidden: z.boolean().optional(),
    status: z.enum(PARTICIPATION_STATUSES).optional(),
    notes: z.string().max(5000).nullable().optional(),
    reminderAt: z.iso.datetime({ offset: true }).nullable().optional(),
    reminderNote: z.string().max(300).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type TrackingUpdateInput = z.infer<typeof trackingUpdateSchema>;

export const CORRECTABLE_FIELDS = [
  'title',
  'organizer',
  'description',
  'city',
  'state',
  'venue',
  'mode',
  'registrationDeadline',
  'registrationOpensOn',
  'registrationUrl',
  'feeInr',
  'totalPrizeInr',
  'finaleDate',
  'minAge',
  'maxAge',
  'contactPhones',
  'contactEmails',
  'other',
] as const;

export const correctionSchema = z.object({
  field: z.enum(CORRECTABLE_FIELDS),
  value: z.string().trim().max(2000),
  note: z.string().trim().max(1000).optional(),
});
export type CorrectionInput = z.infer<typeof correctionSchema>;

/* ----------------------------------------------------------------------------
 * Submissions
 * ------------------------------------------------------------------------- */

export const submissionSchema = z
  .object({
    url: z.url({ protocol: /^https?$/ }).max(2048).optional(),
    text: z.string().max(20_000).optional(),
  })
  .partial();
export type SubmissionInput = z.infer<typeof submissionSchema>;

/* ----------------------------------------------------------------------------
 * Admin: competition editing / manual add
 * ------------------------------------------------------------------------- */

export const roundInputSchema = z.object({
  roundNumber: z.number().int().min(1).max(50).nullable(),
  name: z.string().max(200).nullable(),
  kind: z.enum(['audition', 'semi_final', 'final', 'workshop', 'other']).nullable(),
  mode: z.enum(EVENT_MODES).nullable(),
  startDate: isoDate.nullable(),
  endDate: isoDate.nullable(),
  venue: z.string().max(300).nullable(),
  city: z.string().max(80).nullable(),
  onlinePlatform: z.string().max(200).nullable(),
  submissionRequirements: z.string().max(2000).nullable(),
  songDuration: z.string().max(100).nullable(),
  notes: z.string().max(2000).nullable(),
});
export type RoundInput = z.infer<typeof roundInputSchema>;

export const competitionInputSchema = z.object({
  title: z.string().trim().min(2).max(300),
  organizerName: z.string().trim().max(200).nullable(),
  description: z.string().max(5000).nullable(),
  competitionType: z.enum(COMPETITION_TYPES).nullable(),
  styles: z.array(z.enum(SINGING_STYLES)),
  languages: z.array(z.string().max(40)).max(20),
  mode: z.enum(EVENT_MODES).nullable(),
  city: z.string().max(80).nullable(),
  state: z.string().max(80).nullable(),
  venue: z.string().max(300).nullable(),
  finaleDate: isoDate.nullable(),
  finaleVenue: z.string().max(300).nullable(),
  totalPrizeInr: z.number().nonnegative().nullable(),
  prizeText: z.string().max(1000).nullable(),
  certificates: z.boolean().nullable(),
  benefits: z.array(z.string().max(300)).max(20),
  registration: z.object({
    opensOn: isoDate.nullable(),
    deadline: isoDate.nullable(),
    feeInr: z.number().nonnegative().nullable(),
    feeText: z.string().max(500).nullable(),
    url: z.url({ protocol: /^https?$/ }).max(2048).nullable(),
    phones: z.array(z.string().max(30)).max(10),
    emails: z.array(z.email()).max(10),
    instructions: z.string().max(3000).nullable(),
  }),
  eligibility: z.object({
    minAge: z.number().int().min(0).max(120).nullable(),
    maxAge: z.number().int().min(0).max(120).nullable(),
    genderRestriction: z.enum(['female', 'male', 'other']).nullable(),
    studentStatus: z.enum(['students_only', 'professionals_only', 'amateurs_only']).nullable(),
    experienceRequirement: z.string().max(500).nullable(),
    participationTypes: z.array(z.enum(PARTICIPATION_TYPES)),
    otherRestrictions: z.array(z.string().max(300)).max(20),
  }),
  rounds: z.array(roundInputSchema).max(20),
  sourceUrl: z.url({ protocol: /^https?$/ }).max(2048).nullable().optional(),
  verificationStatus: z.enum(VERIFICATION_STATUSES).optional(),
  status: z.enum(COMPETITION_STATUSES).optional(),
});
export type CompetitionInput = z.infer<typeof competitionInputSchema>;

export const settingsSchema = z.object({
  brandName: z.string().trim().min(1).max(60),
  brandTagline: z.string().trim().max(120),
  discoveryFrequency: z.enum(DISCOVERY_FREQUENCIES),
  geoScopes: z.array(z.enum(GEO_SCOPES)).min(1),
  maxQueriesPerRun: z.number().int().min(1).max(200),
  autoMergeThreshold: z.number().min(0.5).max(1),
  reviewThreshold: z.number().min(0.2).max(0.95),
});
export type AppSettings = z.infer<typeof settingsSchema>;

/* ----------------------------------------------------------------------------
 * Response DTOs
 * ------------------------------------------------------------------------- */

export type MatchReason = { kind: 'positive' | 'neutral' | 'negative'; text: string };
export type EligibilityVerdict = 'eligible' | 'unknown' | 'ineligible';

export interface MatchResult {
  score: number;
  label: 'Excellent match' | 'Good match' | 'Possible match' | 'Low match';
  eligibility: EligibilityVerdict;
  registrationOpen: boolean | null;
  reasons: MatchReason[];
}

export interface OpportunityCard {
  id: string;
  slug: string;
  title: string;
  organizerName: string | null;
  city: string | null;
  state: string | null;
  mode: EventMode | null;
  styles: SingingStyle[];
  competitionType: CompetitionType | null;
  registrationDeadline: string | null;
  finaleDate: string | null;
  feeInr: number | null;
  totalPrizeInr: number | null;
  prizeText: string | null;
  posterUrl: string | null;
  verificationStatus: VerificationStatus;
  status: CompetitionStatus;
  confidence: number | null;
  primarySourceUrl: string | null;
  primarySourcePlatform: SourcePlatform | null;
  firstDiscoveredAt: string;
  isNew: boolean;
  match: MatchResult | null;
  tracking: { saved: boolean; hidden: boolean; status: ParticipationStatus } | null;
}

export interface OpportunityRound {
  id: string;
  roundNumber: number | null;
  name: string | null;
  kind: string | null;
  mode: EventMode | null;
  startDate: string | null;
  endDate: string | null;
  venue: string | null;
  city: string | null;
  onlinePlatform: string | null;
  submissionRequirements: string | null;
  songDuration: string | null;
  notes: string | null;
}

export interface OpportunitySource {
  id: string;
  platform: SourcePlatform;
  url: string | null;
  title: string | null;
  discoveredAt: string;
  posterUrl: string | null;
}

export interface OpportunityDetail extends OpportunityCard {
  description: string | null;
  venue: string | null;
  languages: string[];
  finaleVenue: string | null;
  certificates: boolean | null;
  benefits: string[];
  registration: {
    opensOn: string | null;
    deadline: string | null;
    feeInr: number | null;
    feeText: string | null;
    url: string | null;
    phones: string[];
    emails: string[];
    instructions: string | null;
  };
  eligibility: {
    minAge: number | null;
    maxAge: number | null;
    genderRestriction: string | null;
    studentStatus: string | null;
    experienceRequirement: string | null;
    participationTypes: ParticipationType[];
    otherRestrictions: string[];
  };
  rounds: OpportunityRound[];
  sources: OpportunitySource[];
  provenance: Record<string, FieldProvenance>;
  originalText: string | null;
  lastExtractedAt: string | null;
  trackingDetail: {
    notes: string | null;
    reminderAt: string | null;
    reminderNote: string | null;
    history: { status: ParticipationStatus; at: string; note: string | null }[];
  } | null;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface DashboardStats {
  totalOpportunities: number;
  newThisWeek: number;
  relevant: number;
  closingSoon: number;
  upcomingAuditions: number;
  applied: number;
  saved: number;
}

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  telegramLinked: boolean;
  onboarded: boolean;
}
