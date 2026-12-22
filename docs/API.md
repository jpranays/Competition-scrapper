# REST API

Base path `/api`. JSON in and out (uploads use `multipart/form-data`). Authentication is a session cookie (`surtaal_session`) set by login/register.

State-changing requests from browsers must come from an allowed origin (`APP_URL` / `CORS_ORIGINS`). Input schemas live in `packages/shared/src/api.ts`.

Errors: `{ "error": "message", "issues"?: [{ "path", "message" }] }` with status 400 (validation), 401 (not signed in), 403 (forbidden or bad origin), 404, 409 (conflict), 413 (upload too large), 429 (rate limited) or 500.

## Public

| Method | Path | Notes |
|---|---|---|
| GET | `/health` | `{ ok: true }` if the database responds |
| GET | `/config` | Branding, connected integrations, Telegram bot username |

## Auth (rate limited: 20 per 15 min per IP)

| Method | Path | Body |
|---|---|---|
| POST | `/auth/register` | `{ email, password (≥10), displayName }` → `{ user }` + cookie |
| POST | `/auth/login` | `{ email, password }` → `{ user }` + cookie |
| POST | `/auth/logout` | → 204 |
| GET | `/auth/session` | `{ user \| null }` |

## Me

| Method | Path | Notes |
|---|---|---|
| GET | `/me` | Profile, preferences, notification settings, Telegram status |
| PUT | `/me/profile` | `profileSchema` (birthDate, city, state, experienceLevel, isStudent, gender, bio) |
| PUT | `/me/preferences` | `preferencesSchema`; recomputes matches |
| PUT | `/me/notification-preferences` | `notificationPreferencesSchema` |
| POST | `/me/telegram/link` | → `{ code, url }`: one-time `t.me` link (30 min) |
| DELETE | `/me/telegram` | Disconnect |
| GET | `/me/notifications` | Latest 50 in-app notifications + unread count |
| POST | `/me/notifications/read-all`, `/me/notifications/:id/read` | Mark read |

## Opportunities

| Method | Path | Notes |
|---|---|---|
| GET | `/opportunities` | Query: `q, view (all\|relevant\|new\|closing_soon\|saved\|tracking\|hidden), sort (relevance\|deadline\|newest\|prize), cities, states, styles, modes` (comma lists), `fee (any\|free\|paid), minPrize, deadlineWithinDays, verification (any\|verified\|unverified), eligibleOnly, includeClosed, page, pageSize (≤60)` → `Paginated<OpportunityCard>` |
| GET | `/opportunities/stats` | Dashboard counts |
| GET | `/opportunities/:idOrSlug` | `OpportunityDetail` (rounds, eligibility, registration, sources, provenance, original text, your tracking + history) |
| PATCH | `/opportunities/:id/tracking` | `{ saved?, hidden?, status?, notes?, reminderAt?, reminderNote? }` |
| POST | `/opportunities/:id/corrections` | `{ field, value, note? }` → queued for admin review |

## Submissions (30 per hour per user)

| Method | Path | Notes |
|---|---|---|
| POST | `/submissions` | multipart: `file?` (JPG/PNG/WebP/HEIC/PDF/MP4, ≤10 MB), `url?`, `text?` → 202 `{ id, duplicate }` |
| GET | `/submissions` | Your recent submissions with status (`pending → processing → linked \| needs_review \| not_relevant \| failed`) |
| GET | `/submissions/:id` | One submission |

## Assets

`GET /assets/:id`: stored poster or PDF (authenticated, cached, `nosniff`, sandbox CSP).

## Admin (role `admin`)

| Method | Path | Notes |
|---|---|---|
| GET | `/admin/overview` | Counts, integrations, queue stats, last discovery run |
| GET | `/admin/reviews?status=open` | Review queue with both competitions summarised |
| POST | `/admin/reviews/:id/resolve` | `{ action: approve \| reject \| merge \| keep_separate \| apply \| dismiss }` |
| GET | `/admin/competitions?q&status&page` | All listings |
| GET/PUT | `/admin/competitions/:id` | Editable `competitionInputSchema`; changed fields become admin-verified |
| POST | `/admin/competitions` | Manual add (optional `sourceUrl` kept as source) |
| POST | `/admin/competitions/:id/status` | `{ action: verify \| reject \| restore \| expire }` |
| POST | `/admin/competitions/:id/merge` | `{ targetId }` |
| POST | `/admin/competitions/bulk-status` | `{ ids[], action: verify \| reject }` |
| GET | `/admin/announcements?status` | Incoming items; `POST /admin/announcements/:id/reprocess` |
| GET/POST/PATCH | `/admin/sources`, `/admin/sources/:id` | Discovery sources (`enabled`, `config`) |
| POST | `/admin/discovery/run` | `{ sourceKeys? }` → queued |
| GET/POST/PATCH/DELETE | `/admin/keywords[/:id]` | Search keywords |
| GET | `/admin/jobs` | Discovery runs with logs |
| GET | `/admin/extraction-logs?announcementId&failedOnly` | AI/OCR extraction log |
| GET/PATCH | `/admin/users[/:id]` | `{ role?, disabled? }` |
| GET | `/admin/notifications?status&channel` | Telegram/email delivery log |
| GET/PUT | `/admin/settings` | Branding, discovery frequency, geo scope, thresholds (reschedules discovery) |

## Telegram webhook

`POST /api/telegram/webhook`: only in `TELEGRAM_MODE=webhook`. Telegram's `X-Telegram-Bot-Api-Secret-Token` header must match `TELEGRAM_WEBHOOK_SECRET`.
