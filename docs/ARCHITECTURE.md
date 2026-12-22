# Architecture

## Design decisions

| Decision | Why |
|---|---|
| **Postgres for everything** (data, job queue via pg-boss, posters as `bytea`) | One managed service (Supabase) is enough for the MVP. Retries, cron schedules and backups come with the database. Render/Railway disks are ephemeral, so posters must live somewhere durable. |
| **pg-boss instead of BullMQ/Redis** | Same guarantees (retries with backoff, cron, singleton jobs, dead jobs kept) without running Redis. Swap via the `JobQueue` interface in `apps/api/src/jobs/queue.ts`. |
| **Express 5 + Drizzle** | Small surface, typed SQL, and SQL migrations committed under `apps/api/drizzle`. |
| **Session cookies, not JWTs** | Revocable sessions. Only a SHA-256 of the token is stored. Cookies are httpOnly and SameSite=Lax, and an Origin check blocks CSRF. |
| **Vercel rewrite `/api/*` → API** | The browser sees one origin, so cookies stay first-party and CORS is not needed in production. |
| **AI behind an interface** (`AiProvider`) | Gemini today. The extractor, OCR fallback and tests do not depend on it. |
| **Never invent** | Extraction output is validated with zod and then *grounded* against the source text. |

## Data model (main tables)

- `users`, `sessions`, `user_profiles`, `user_preferences`, `notification_preferences`
- `organizers`, `categories` (singing styles), `competitions`, with child tables `competition_categories`, `competition_eligibility` (1:1), `competition_registrations` (1:1) and `competition_rounds` (1:n)
- `assets` (posters/PDFs, deduplicated by SHA-256)
- `discovery_sources`, `search_keywords`, `discovery_jobs` (each run with its log)
- `source_announcements`: every discovered or submitted item, idempotent by content hash. `competition_sources` links many announcements to one competition.
- `ai_extraction_logs`: provider, model, prompt version, raw output, validation issues, confidence, tokens, duration
- `admin_reviews`: possible duplicates, low confidence, verification, user corrections. `field_corrections` holds the details.
- `user_competitions`: saved/hidden/participation status/notes/personal reminder, per user. `application_events` keeps the status history. `user_matches` caches the score and reasons.
- `notifications`: one row per logical alert per channel. A unique `dedupe_key` guarantees no duplicate sends.
- `app_settings`: branding, discovery frequency, geographic scope and thresholds.

Row-level security is enabled on every table (migration `0001_enable_rls.sql`). The API connects as the owner, so this only blocks Supabase's public `anon`/`authenticated` roles.

## Ingestion pipeline (`services/ingest/pipeline.ts`)

1. **Create announcement**: normalise the URL, store media (sniffed by magic bytes, images re-encoded to WebP, EXIF stripped, perceptual hash computed) and hash the content. Duplicates of an already-seen item are ignored.
2. **Retrieve permitted content**: pages are fetched through `safeFetch`. It allows http(s) only, validates DNS on every connect (no private/link-local/metadata IPs), re-checks each redirect, and caps size and time. Discovered URLs also respect `robots.txt`. Instagram/Facebook/WhatsApp URLs are **never fetched**.
3. **QR codes**: QR codes on posters are decoded (jsQR, scanning the whole image and then each quadrant). The page each link opens is read through `safeFetch`, and its text is added to the source text as stated content. If that page is a registration form, it becomes the registration link.
4. **Pre-filter**: discovered text-only items with no singing or competition signal are dropped without an AI call.
5. **Extract**: Gemini gets the media plus text wrapped in `<untrusted_content>` with a system instruction that treats it as data. Structured output follows the shared zod schema. If the AI is unavailable or fails, OCR runs (for images) followed by the rule-based extractor.
6. **Validate and ground** (`extraction/finalize.ts`): loose values are coerced, invalid fields are nulled rather than rejecting the whole record, phones, emails and links missing from the source are **removed**, dates and amounts that can't be matched are marked *inferred*, and the confidence score is computed.
7. **Require actionable facts**: the record needs a title plus at least one date, contact or link.
8. **Dedupe** (`services/dedupe.ts`): additive signals with conflict penalties. Phone numbers alone never merge. The same identity with conflicting dates (a new edition or a postponement) goes to **review**.
9. **Save**: create a new record or fill gaps in the existing one. Admin-verified and user-corrected fields are never overwritten. When two sources state different values for the prize, deadline, finale, fee or age limits, the existing value is kept and a verification review is opened. Changes to dates, venue or links notify people tracking that competition.
10. **Match and notify**: scores are recomputed for every user, and new-match alerts are queued (never for closed registrations).

## Matching (`services/matching.ts`)

Score = geography (30) + style (25) + eligibility (25) + registration open (10) + preferences (10).

Unknown information scores neutrally and is explained ("No age limit stated — check the poster"). Only an explicit conflict, such as a stated age limit, a stated gender restriction or a students-only rule, marks a listing *ineligible*. Closed registrations are capped at 20.

## Reminders (`services/notifications/notifications.ts`)

The **planner** (hourly) is idempotent. For each saved or interested competition it picks the smallest reminder bucket (from the user's 7/3/1 setting) that covers the days left, so someone who saves a listing two days before the deadline gets one "closes in 2 days" alert, not three.

The dedupe key includes the deadline, so a changed deadline produces new reminders and the **dispatcher** cancels the stale ones. Audition-day reminders go to people marked applied, audition scheduled or shortlisted.

## Discovery (`services/discovery/`)

Adapters implement `DiscoveryAdapter`, either `pull` (polled on schedule) or `push` (fed by submissions). Each run picks the least recently used keywords, generates new ones from recently discovered competitions (organiser names, style × city), runs the sources one after another with a per-source timeout, and records per-source health: healthy → degraded → failing after 3 consecutive failures. One failing source never stops the others.

To add a source: implement `DiscoveryAdapter`, register it in `ADAPTERS`, add the type to `DISCOVERY_SOURCE_TYPES`, and seed a row.

## Security checklist

Hashed passwords (scrypt, OWASP parameters) · hashed session tokens · CSRF origin check · rate limits on auth, submissions and the API · zod validation on every input · authorization checks on every user-owned resource · SSRF-hardened fetching · uploads limited to 10 MB, type sniffed, images re-encoded · assets served with `nosniff` and a sandbox CSP · AI output validated and grounded · prompt-injection delimiters · secrets only in environment variables · Helmet headers · RLS on Supabase.

**Backups:** Supabase takes daily backups (point-in-time recovery on paid plans). For self-hosted Postgres, schedule `pg_dump`. Posters are in the database, so one backup covers everything.
