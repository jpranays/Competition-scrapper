import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import type {
  AnnouncementStatus,
  CompetitionStatus,
  CompetitionType,
  DiscoveryFrequency,
  DiscoverySourceType,
  EventMode,
  ExperienceLevel,
  FieldProvenance,
  MatchReason,
  NotificationChannel,
  NotificationStatus,
  NotificationType,
  ParticipationStatus,
  ParticipationType,
  ReviewStatus,
  ReviewType,
  SingingStyle,
  SourceHealth,
  SourcePlatform,
  UserRole,
  VerificationStatus,
} from '@surtaal/shared';

/* Custom column types ------------------------------------------------------ */

const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/* Users & auth ------------------------------------------------------------- */

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    displayName: text('display_name').notNull(),
    role: text('role').$type<UserRole>().notNull().default('user'),
    telegramChatId: text('telegram_chat_id'),
    telegramUsername: text('telegram_username'),
    telegramLinkCode: text('telegram_link_code'),
    telegramLinkCodeExpiresAt: timestamp('telegram_link_code_expires_at', { withTimezone: true }),
    disabledAt: timestamp('disabled_at', { withTimezone: true }),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('users_email_uq').on(t.email),
    uniqueIndex('users_telegram_chat_uq').on(t.telegramChatId),
    uniqueIndex('users_telegram_link_code_uq').on(t.telegramLinkCode),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    /** SHA-256 of the opaque session token; the raw token only lives in the cookie. */
    tokenHash: text('token_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    userAgent: text('user_agent'),
    ip: text('ip'),
    createdAt: createdAt(),
  },
  (t) => [index('sessions_user_idx').on(t.userId), index('sessions_expires_idx').on(t.expiresAt)],
);

export const userProfiles = pgTable('user_profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  birthDate: date('birth_date', { mode: 'string' }),
  city: text('city'),
  state: text('state'),
  experienceLevel: text('experience_level').$type<ExperienceLevel>(),
  isStudent: boolean('is_student'),
  gender: text('gender').$type<'female' | 'male' | 'other'>(),
  bio: text('bio'),
  onboardedAt: timestamp('onboarded_at', { withTimezone: true }),
  updatedAt: updatedAt(),
});

export const userPreferences = pgTable('user_preferences', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  preferredCities: text('preferred_cities').array().notNull().default(sql`'{}'::text[]`),
  preferredStates: text('preferred_states').array().notNull().default(sql`'{}'::text[]`),
  allIndia: boolean('all_india').notNull().default(false),
  onlineOnly: boolean('online_only').notNull().default(false),
  includeInternationalOnline: boolean('include_international_online').notNull().default(true),
  willingToTravel: boolean('willing_to_travel').notNull().default(false),
  styles: text('styles').array().$type<SingingStyle[]>().notNull().default(sql`'{}'::text[]`),
  allStyles: boolean('all_styles').notNull().default(true),
  participationTypes: text('participation_types').array().$type<ParticipationType[]>().notNull().default(sql`'{}'::text[]`),
  feePreference: text('fee_preference').$type<'any' | 'free_only'>().notNull().default('any'),
  minPrizeInr: integer('min_prize_inr'),
  auditionMode: text('audition_mode').$type<'any' | 'online' | 'offline'>().notNull().default('any'),
  updatedAt: updatedAt(),
});

export const notificationPreferences = pgTable('notification_preferences', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  telegramEnabled: boolean('telegram_enabled').notNull().default(true),
  emailEnabled: boolean('email_enabled').notNull().default(false),
  notifyNewMatches: boolean('notify_new_matches').notNull().default(true),
  minMatchScore: integer('min_match_score').notNull().default(60),
  reminderDays: integer('reminder_days').array().notNull().default(sql`'{7,3,1}'::int[]`),
  auditionDayReminder: boolean('audition_day_reminder').notNull().default(true),
  remindForStrongMatches: boolean('remind_for_strong_matches').notNull().default(false),
  notifyUpdates: boolean('notify_updates').notNull().default(true),
  updatedAt: updatedAt(),
});

/* Competitions ------------------------------------------------------------- */

export const organizers = pgTable(
  'organizers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    normalizedName: text('normalized_name').notNull(),
    website: text('website'),
    phones: text('phones').array().notNull().default(sql`'{}'::text[]`),
    emails: text('emails').array().notNull().default(sql`'{}'::text[]`),
    instagramHandle: text('instagram_handle'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('organizers_normalized_idx').on(t.normalizedName)],
);

export const categories = pgTable('categories', {
  slug: text('slug').$type<SingingStyle>().primaryKey(),
  name: text('name').notNull(),
});

export const competitions = pgTable(
  'competitions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    normalizedTitle: text('normalized_title').notNull(),
    organizerId: uuid('organizer_id').references(() => organizers.id, { onDelete: 'set null' }),
    description: text('description'),
    competitionType: text('competition_type').$type<CompetitionType>(),
    languages: text('languages').array().notNull().default(sql`'{}'::text[]`),
    mode: text('mode').$type<EventMode>(),
    city: text('city'),
    state: text('state'),
    venue: text('venue'),
    finaleDate: date('finale_date', { mode: 'string' }),
    finaleVenue: text('finale_venue'),
    totalPrizeInr: bigint('total_prize_inr', { mode: 'number' }),
    prizeText: text('prize_text'),
    certificates: boolean('certificates'),
    benefits: text('benefits').array().notNull().default(sql`'{}'::text[]`),
    posterAssetId: uuid('poster_asset_id').references(() => assets.id, { onDelete: 'set null' }),
    /** 64-bit perceptual hash (hex) of the primary poster, for image-similarity dedupe. */
    posterHash: text('poster_hash'),
    status: text('status').$type<CompetitionStatus>().notNull().default('discovered'),
    verificationStatus: text('verification_status').$type<VerificationStatus>().notNull().default('needs_verification'),
    confidence: real('confidence'),
    provenance: jsonb('provenance').$type<Record<string, FieldProvenance>>().notNull().default({}),
    originalText: text('original_text'),
    embedding: jsonb('embedding').$type<number[] | null>(),
    mergedIntoId: uuid('merged_into_id').references((): AnyPgColumn => competitions.id, { onDelete: 'set null' }),
    lastExtractedAt: timestamp('last_extracted_at', { withTimezone: true }),
    firstDiscoveredAt: timestamp('first_discovered_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    searchVector: tsvector('search_vector').generatedAlwaysAs(
      sql`setweight(to_tsvector('simple', coalesce(title, '')), 'A') || setweight(to_tsvector('simple', coalesce(city, '') || ' ' || coalesce(state, '') || ' ' || coalesce(venue, '')), 'B') || setweight(to_tsvector('simple', coalesce(description, '')), 'C') || setweight(to_tsvector('simple', coalesce(original_text, '')), 'D')`,
    ),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('competitions_slug_uq').on(t.slug),
    index('competitions_status_idx').on(t.status),
    index('competitions_normalized_title_idx').on(t.normalizedTitle),
    index('competitions_city_idx').on(t.city),
    index('competitions_finale_idx').on(t.finaleDate),
    index('competitions_discovered_idx').on(t.firstDiscoveredAt),
    index('competitions_search_idx').using('gin', t.searchVector),
  ],
);

export const competitionCategories = pgTable(
  'competition_categories',
  {
    competitionId: uuid('competition_id')
      .notNull()
      .references(() => competitions.id, { onDelete: 'cascade' }),
    categorySlug: text('category_slug')
      .$type<SingingStyle>()
      .notNull()
      .references(() => categories.slug, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.competitionId, t.categorySlug] }), index('competition_categories_slug_idx').on(t.categorySlug)],
);

export const competitionEligibility = pgTable('competition_eligibility', {
  competitionId: uuid('competition_id')
    .primaryKey()
    .references(() => competitions.id, { onDelete: 'cascade' }),
  minAge: integer('min_age'),
  maxAge: integer('max_age'),
  genderRestriction: text('gender_restriction').$type<'female' | 'male' | 'other'>(),
  studentStatus: text('student_status').$type<'students_only' | 'professionals_only' | 'amateurs_only'>(),
  experienceRequirement: text('experience_requirement'),
  participationTypes: text('participation_types').array().$type<ParticipationType[]>().notNull().default(sql`'{}'::text[]`),
  otherRestrictions: text('other_restrictions').array().notNull().default(sql`'{}'::text[]`),
});

export const competitionRegistrations = pgTable(
  'competition_registrations',
  {
    competitionId: uuid('competition_id')
      .primaryKey()
      .references(() => competitions.id, { onDelete: 'cascade' }),
    opensOn: date('opens_on', { mode: 'string' }),
    deadline: date('deadline', { mode: 'string' }),
    feeInr: integer('fee_inr'),
    feeText: text('fee_text'),
    url: text('url'),
    phones: text('phones').array().notNull().default(sql`'{}'::text[]`),
    emails: text('emails').array().notNull().default(sql`'{}'::text[]`),
    instructions: text('instructions'),
  },
  (t) => [index('competition_registrations_deadline_idx').on(t.deadline), index('competition_registrations_url_idx').on(t.url)],
);

export const competitionRounds = pgTable(
  'competition_rounds',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    competitionId: uuid('competition_id')
      .notNull()
      .references(() => competitions.id, { onDelete: 'cascade' }),
    roundNumber: integer('round_number'),
    name: text('name'),
    kind: text('kind').$type<'audition' | 'semi_final' | 'final' | 'workshop' | 'other'>(),
    mode: text('mode').$type<EventMode>(),
    startDate: date('start_date', { mode: 'string' }),
    endDate: date('end_date', { mode: 'string' }),
    venue: text('venue'),
    city: text('city'),
    onlinePlatform: text('online_platform'),
    submissionRequirements: text('submission_requirements'),
    songDuration: text('song_duration'),
    notes: text('notes'),
  },
  (t) => [index('competition_rounds_competition_idx').on(t.competitionId), index('competition_rounds_start_idx').on(t.startDate)],
);

/* Assets (posters) — stored in Postgres so they survive ephemeral hosts. ---- */

export const assets = pgTable(
  'assets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sha256: text('sha256').notNull(),
    mimeType: text('mime_type').notNull(),
    bytes: integer('bytes').notNull(),
    width: integer('width'),
    height: integer('height'),
    data: bytea('data').notNull(),
    originalFilename: text('original_filename'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('assets_sha256_uq').on(t.sha256)],
);

/* Discovery ---------------------------------------------------------------- */

export const discoverySources = pgTable(
  'discovery_sources',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: text('key').notNull(),
    type: text('type').$type<DiscoverySourceType>().notNull(),
    name: text('name').notNull(),
    description: text('description'),
    config: jsonb('config').$type<Record<string, unknown>>().notNull().default({}),
    enabled: boolean('enabled').notNull().default(true),
    health: text('health').$type<SourceHealth>().notNull().default('not_configured'),
    healthDetail: text('health_detail'),
    lastRunAt: timestamp('last_run_at', { withTimezone: true }),
    lastSuccessAt: timestamp('last_success_at', { withTimezone: true }),
    lastError: text('last_error'),
    consecutiveFailures: integer('consecutive_failures').notNull().default(0),
    totalCandidates: integer('total_candidates').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('discovery_sources_key_uq').on(t.key)],
);

export const searchKeywords = pgTable(
  'search_keywords',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    query: text('query').notNull(),
    language: text('language').notNull().default('en'),
    region: text('region'),
    enabled: boolean('enabled').notNull().default(true),
    generated: boolean('generated').notNull().default(false),
    lastRunAt: timestamp('last_run_at', { withTimezone: true }),
    lastResultCount: integer('last_result_count'),
    totalRelevant: integer('total_relevant').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('search_keywords_query_uq').on(sql`lower(${t.query})`), index('search_keywords_last_run_idx').on(t.lastRunAt)],
);

/** One row per web search made: drives free-allowance budgets, provider rotation and provider scoring. */
export const searchUsage = pgTable(
  'search_usage',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    provider: text('provider').$type<DiscoverySourceType>().notNull(),
    keywordId: uuid('keyword_id').references(() => searchKeywords.id, { onDelete: 'set null' }),
    ok: boolean('ok').notNull(),
    /** In the provider's own unit: searches, credits or US dollars. */
    cost: doublePrecision('cost').notNull().default(0),
    results: integer('results').notNull().default(0),
    relevant: integer('relevant').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index('search_usage_provider_idx').on(t.provider, t.createdAt), index('search_usage_keyword_idx').on(t.keywordId, t.createdAt)],
);

export const discoveryJobs = pgTable(
  'discovery_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    trigger: text('trigger').$type<'schedule' | 'manual'>().notNull(),
    status: text('status').$type<'running' | 'succeeded' | 'partial' | 'failed'>().notNull().default('running'),
    sourceKeys: text('source_keys').array().notNull().default(sql`'{}'::text[]`),
    candidatesFound: integer('candidates_found').notNull().default(0),
    newAnnouncements: integer('new_announcements').notNull().default(0),
    queriesRun: integer('queries_run').notNull().default(0),
    errors: jsonb('errors').$type<{ source: string; message: string }[]>().notNull().default([]),
    log: jsonb('log').$type<{ at: string; level: 'info' | 'warn' | 'error'; message: string }[]>().notNull().default([]),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [index('discovery_jobs_started_idx').on(t.startedAt)],
);

export const sourceAnnouncements = pgTable(
  'source_announcements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sourceId: uuid('source_id').references(() => discoverySources.id, { onDelete: 'set null' }),
    discoveryJobId: uuid('discovery_job_id').references(() => discoveryJobs.id, { onDelete: 'set null' }),
    platform: text('platform').$type<SourcePlatform>().notNull(),
    url: text('url'),
    normalizedUrl: text('normalized_url'),
    title: text('title'),
    rawText: text('raw_text'),
    /** Primary media (poster image, PDF or short video) stored in `assets`. */
    imageAssetId: uuid('image_asset_id').references(() => assets.id, { onDelete: 'set null' }),
    imageHash: text('image_hash'),
    /** Remote poster/thumbnail URL reported by a discovery adapter, fetched during processing. */
    mediaUrl: text('media_url'),
    /** Telegram chat to reply to with the extraction result (bot submissions). */
    replyChatId: text('reply_chat_id'),
    /** Hash of url+text+image used to make ingestion idempotent. */
    contentHash: text('content_hash').notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    submittedByUserId: uuid('submitted_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    submittedVia: text('submitted_via').$type<'web' | 'telegram' | 'discovery' | 'admin'>().notNull().default('discovery'),
    status: text('status').$type<AnnouncementStatus>().notNull().default('pending'),
    statusDetail: text('status_detail'),
    attempts: integer('attempts').notNull().default(0),
    discoveredAt: timestamp('discovered_at', { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('source_announcements_content_hash_uq').on(t.contentHash),
    index('source_announcements_normalized_url_idx').on(t.normalizedUrl),
    index('source_announcements_status_idx').on(t.status),
    index('source_announcements_submitter_idx').on(t.submittedByUserId),
  ],
);

/** Link table: which announcements describe which competition (many announcements → one competition). */
export const competitionSources = pgTable(
  'competition_sources',
  {
    competitionId: uuid('competition_id')
      .notNull()
      .references(() => competitions.id, { onDelete: 'cascade' }),
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => sourceAnnouncements.id, { onDelete: 'cascade' }),
    isPrimary: boolean('is_primary').notNull().default(false),
    matchedBy: text('matched_by').$type<'created' | 'auto_merge' | 'admin_merge' | 'manual'>().notNull(),
    similarity: real('similarity'),
    linkedAt: timestamp('linked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.competitionId, t.announcementId] }), uniqueIndex('competition_sources_announcement_uq').on(t.announcementId)],
);

export const aiExtractionLogs = pgTable(
  'ai_extraction_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    announcementId: uuid('announcement_id').references(() => sourceAnnouncements.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    model: text('model'),
    promptVersion: text('prompt_version').notNull(),
    inputKind: text('input_kind').$type<'image' | 'text' | 'pdf' | 'video' | 'mixed'>().notNull(),
    rawOutput: jsonb('raw_output'),
    validated: boolean('validated').notNull(),
    validationIssues: jsonb('validation_issues').$type<string[]>().notNull().default([]),
    confidence: real('confidence'),
    durationMs: integer('duration_ms'),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    error: text('error'),
    createdAt: createdAt(),
  },
  (t) => [index('ai_extraction_logs_announcement_idx').on(t.announcementId), index('ai_extraction_logs_created_idx').on(t.createdAt)],
);

export const adminReviews = pgTable(
  'admin_reviews',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: text('type').$type<ReviewType>().notNull(),
    status: text('status').$type<ReviewStatus>().notNull().default('open'),
    competitionId: uuid('competition_id').references(() => competitions.id, { onDelete: 'cascade' }),
    candidateCompetitionId: uuid('candidate_competition_id').references(() => competitions.id, { onDelete: 'cascade' }),
    announcementId: uuid('announcement_id').references(() => sourceAnnouncements.id, { onDelete: 'set null' }),
    similarity: real('similarity'),
    reasons: jsonb('reasons').$type<string[]>().notNull().default([]),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    submittedByUserId: uuid('submitted_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    resolvedByUserId: uuid('resolved_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    resolution: text('resolution'),
    createdAt: createdAt(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [index('admin_reviews_status_idx').on(t.status, t.type), index('admin_reviews_competition_idx').on(t.competitionId)],
);

/* User ↔ competition ------------------------------------------------------- */

export const userCompetitions = pgTable(
  'user_competitions',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    competitionId: uuid('competition_id')
      .notNull()
      .references(() => competitions.id, { onDelete: 'cascade' }),
    saved: boolean('saved').notNull().default(false),
    hidden: boolean('hidden').notNull().default(false),
    status: text('status').$type<ParticipationStatus>().notNull().default('none'),
    notes: text('notes'),
    reminderAt: timestamp('reminder_at', { withTimezone: true }),
    reminderNote: text('reminder_note'),
    savedAt: timestamp('saved_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.competitionId] }), index('user_competitions_competition_idx').on(t.competitionId)],
);

/** Application tracking history: every participation status change. */
export const applicationEvents = pgTable(
  'application_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    competitionId: uuid('competition_id')
      .notNull()
      .references(() => competitions.id, { onDelete: 'cascade' }),
    status: text('status').$type<ParticipationStatus>().notNull(),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [index('application_events_user_comp_idx').on(t.userId, t.competitionId)],
);

/** Cached relevance of a competition for a user (recomputed on change). */
export const userMatches = pgTable(
  'user_matches',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    competitionId: uuid('competition_id')
      .notNull()
      .references(() => competitions.id, { onDelete: 'cascade' }),
    score: integer('score').notNull(),
    eligibility: text('eligibility').$type<'eligible' | 'unknown' | 'ineligible'>().notNull(),
    reasons: jsonb('reasons').$type<MatchReason[]>().notNull(),
    computedAt: timestamp('computed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.competitionId] }), index('user_matches_user_score_idx').on(t.userId, t.score)],
);

export const fieldCorrections = pgTable(
  'field_corrections',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    competitionId: uuid('competition_id')
      .notNull()
      .references(() => competitions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    field: text('field').notNull(),
    previousValue: jsonb('previous_value'),
    proposedValue: text('proposed_value').notNull(),
    note: text('note'),
    status: text('status').$type<'pending' | 'applied' | 'rejected'>().notNull().default('pending'),
    createdAt: createdAt(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [index('field_corrections_competition_idx').on(t.competitionId), index('field_corrections_status_idx').on(t.status)],
);

/* Notifications ------------------------------------------------------------ */

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    competitionId: uuid('competition_id').references(() => competitions.id, { onDelete: 'cascade' }),
    type: text('type').$type<NotificationType>().notNull(),
    channel: text('channel').$type<NotificationChannel>().notNull(),
    /** Unique per logical notification + channel; guarantees no duplicate sends. */
    dedupeKey: text('dedupe_key').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull().defaultNow(),
    status: text('status').$type<NotificationStatus>().notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('notifications_dedupe_uq').on(t.dedupeKey),
    index('notifications_due_idx').on(t.status, t.scheduledFor),
    index('notifications_user_idx').on(t.userId, t.createdAt),
  ],
);

/* Settings ----------------------------------------------------------------- */

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: updatedAt(),
});

export type DiscoveryFrequencySetting = DiscoveryFrequency;
