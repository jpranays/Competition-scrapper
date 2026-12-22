/**
 * Domain vocabularies shared by the API, workers, Telegram bot and web app.
 * Keep values stable: they are persisted in the database.
 */

export const SINGING_STYLES = [
  'bollywood_playback',
  'indian_classical',
  'hindustani_classical',
  'carnatic_classical',
  'semi_classical',
  'ghazal',
  'bhajan_devotional',
  'marathi',
  'western_pop',
  'folk',
  'sufi',
  'patriotic',
  'other',
] as const;
export type SingingStyle = (typeof SINGING_STYLES)[number];

export const SINGING_STYLE_LABELS: Record<SingingStyle, string> = {
  bollywood_playback: 'Bollywood / Playback',
  indian_classical: 'Indian Classical',
  hindustani_classical: 'Hindustani Classical',
  carnatic_classical: 'Carnatic Classical',
  semi_classical: 'Semi-classical',
  ghazal: 'Ghazal',
  bhajan_devotional: 'Bhajan / Devotional',
  marathi: 'Marathi music',
  western_pop: 'Western / Pop',
  folk: 'Folk',
  sufi: 'Sufi',
  patriotic: 'Patriotic',
  other: 'Other',
};

export const PARTICIPATION_TYPES = ['solo', 'duet', 'group'] as const;
export type ParticipationType = (typeof PARTICIPATION_TYPES)[number];

export const EVENT_MODES = ['online', 'offline', 'hybrid'] as const;
export type EventMode = (typeof EVENT_MODES)[number];

export const COMPETITION_TYPES = [
  'competition',
  'audition',
  'talent_hunt',
  'reality_show',
  'festival',
  'scholarship',
  'other',
] as const;
export type CompetitionType = (typeof COMPETITION_TYPES)[number];

/** Global lifecycle of a competition record (independent of any user). */
export const COMPETITION_STATUSES = [
  'discovered',
  'under_review',
  'verified',
  'rejected',
  'expired',
  'merged',
] as const;
export type CompetitionStatus = (typeof COMPETITION_STATUSES)[number];

export const VERIFICATION_STATUSES = ['unverified', 'needs_verification', 'verified'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

/** A single user's participation status for one competition. */
export const PARTICIPATION_STATUSES = [
  'none',
  'interested',
  'applied',
  'audition_scheduled',
  'shortlisted',
  'won',
  'rejected',
  'withdrawn',
] as const;
export type ParticipationStatus = (typeof PARTICIPATION_STATUSES)[number];

export const PARTICIPATION_STATUS_LABELS: Record<ParticipationStatus, string> = {
  none: 'Not tracking',
  interested: 'Interested',
  applied: 'Applied',
  audition_scheduled: 'Audition scheduled',
  shortlisted: 'Shortlisted',
  won: 'Won',
  rejected: 'Not selected',
  withdrawn: 'Withdrawn',
};

export const EXPERIENCE_LEVELS = ['beginner', 'intermediate', 'professional'] as const;
export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];

export const SOURCE_PLATFORMS = [
  'instagram',
  'facebook',
  'youtube',
  'telegram',
  'website',
  'web_search',
  'rss',
  'manual',
  'whatsapp',
  'other',
] as const;
export type SourcePlatform = (typeof SOURCE_PLATFORMS)[number];

export const DISCOVERY_SOURCE_TYPES = [
  'brave_search',
  'serpapi',
  'serper',
  'tavily',
  'exa',
  'website',
  'rss',
  'youtube',
  'telegram_channel',
  'telegram_bot',
  'manual_submission',
  'instagram_submission',
  'facebook_submission',
] as const;
export type DiscoverySourceType = (typeof DISCOVERY_SOURCE_TYPES)[number];

export const SOURCE_HEALTH = ['healthy', 'degraded', 'failing', 'not_configured', 'disabled', 'manual'] as const;
export type SourceHealth = (typeof SOURCE_HEALTH)[number];

export const ANNOUNCEMENT_STATUSES = [
  'pending',
  'processing',
  'extracted',
  'linked',
  'needs_review',
  'not_relevant',
  'failed',
] as const;
export type AnnouncementStatus = (typeof ANNOUNCEMENT_STATUSES)[number];

export const NOTIFICATION_TYPES = [
  'new_match',
  'deadline_reminder',
  'audition_reminder',
  'competition_updated',
  'personal_reminder',
  'submission_result',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_CHANNELS = ['in_app', 'telegram', 'email'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_STATUSES = ['pending', 'sent', 'failed', 'skipped', 'cancelled'] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const REVIEW_TYPES = ['verification', 'possible_duplicate', 'low_confidence', 'user_correction'] as const;
export type ReviewType = (typeof REVIEW_TYPES)[number];

export const REVIEW_STATUSES = ['open', 'resolved', 'dismissed'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const USER_ROLES = ['user', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const DISCOVERY_FREQUENCIES = ['every_3_hours', 'every_6_hours', 'every_12_hours', 'daily', 'weekly', 'off'] as const;
export type DiscoveryFrequency = (typeof DISCOVERY_FREQUENCIES)[number];

export const GEO_SCOPES = ['pune', 'mumbai', 'maharashtra', 'all_india', 'online', 'international_online'] as const;
export type GeoScope = (typeof GEO_SCOPES)[number];

/** Provenance of an extracted value. */
export const FIELD_PROVENANCE = ['stated', 'inferred', 'user_corrected', 'admin_verified'] as const;
export type FieldProvenance = (typeof FIELD_PROVENANCE)[number];
