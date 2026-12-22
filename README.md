# SurTaal: Singer's Opportunity Hub

SurTaal finds singing competitions, auditions and talent hunts across India, so singers don't have to search for them.

It collects announcements from the web, event feeds, YouTube, Telegram channels and user submissions (posters, PDFs, screenshots, links and forwarded posts). It reads each one with AI vision, OCR or deterministic parsers, removes duplicates, ranks the results for each singer and sends reminders before registration closes.

> **The discovery engine is the product; the dashboard is the interface.**

---

## What works today

| Area | Status |
|---|---|
| Accounts, sessions, roles (user/admin) | ✅ Email + password (scrypt), httpOnly session cookies, CSRF origin checks, rate limits |
| Preferences & profile | ✅ Cities/states, online-only, travel, styles, solo/duet/group, fees, min prize, audition mode, age/gender/student status (all optional) |
| Submissions (web) | ✅ Poster/screenshot/PDF upload, links, pasted captions (Hindi/Marathi/English) |
| Submissions (Telegram bot) | ✅ Forward photos, PDFs, short videos, links or posts; bot replies with what it read; ⭐ Save buttons |
| Poster understanding | ✅ Gemini vision (structured JSON + schema validation) when `GEMINI_API_KEY` is set; ✅ tesseract OCR + rule-based extractor otherwise; ✅ QR codes on posters are decoded and the linked registration page is read |
| Anti-hallucination | ✅ Phones, emails and links that don't literally appear in the source are removed; unverifiable dates/amounts are marked “interpreted” |
| Duplicate detection | ✅ Links, contacts, name similarity, dates, city, perceptual poster hash, semantic embeddings (with Gemini); uncertain cases go to an admin review queue; conflicting facts between sources are flagged, never silently overwritten |
| Relevance matching | ✅ 0–100 score with plain-language reasons; missing profile data never excludes an opportunity |
| Dashboard, Discover, detail, tracker | ✅ Filters, search, sorting, save/interest/applied/audition/shortlist/won lifecycle, notes, personal reminders, hide, share, corrections |
| Notifications | ✅ In-app, Telegram, email (SMTP); new matches, 7/3/1-day deadline reminders, audition-day reminders, updates to saved listings; deduplicated and never sent for closed listings |
| Automated discovery | ✅ Web search shared across Serper, SerpApi, Tavily, Exa and Brave within their free allowances, YouTube Data API, RSS/Atom feeds, public websites (robots.txt-aware), Telegram channels (bot as admin); scheduled with pg-boss; per-source health |
| Admin | ✅ Review queue (duplicates, low confidence, verification, user corrections), edit/add/verify/reject/merge listings, sources & keywords, discovery runs and logs, AI extraction logs, alert delivery, users, branding and schedule |

### Integrations that need your credentials

Nothing is faked. Without a key, the related source shows **"Needs setup"** in Admin → Sources and the rest of the app keeps working.

- **Gemini** for poster vision and semantic dedupe. Without it, OCR and the rule-based extractor are used, at lower confidence.
- **Telegram bot**, **SMTP email**, **Serper**, **SerpApi**, **Tavily**, **Exa**, **Brave Search**, **YouTube**. Setup steps are in [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).
- **Instagram/Facebook** are never scraped. Users submit the post link along with a screenshot, or forward the post to the bot, and the link is kept as the original source. Public captions also turn up through web search. The reasons are explained in the integrations doc.

> Google's Custom Search JSON API is closed to new customers and shuts down on 1 January 2027, so web search uses other providers instead.

---

## Quick start (local)

Prerequisites: **Node.js 22.12+**, and either **Docker** (for Postgres) or any PostgreSQL 14+ (a free Supabase project works).

```bash
npm install
npm run db:up                                  # starts Postgres in Docker (skip if you use Supabase)
cp apps/api/.env.example apps/api/.env         # then edit: ADMIN_EMAILS, SEED_ADMIN_* and any API keys
npm run db:seed:demo                           # migrations + categories, sources, keywords, reference competition, demo user
npm run db:check                               # read-only: which database is in use, and row counts per table
npm run dev                                    # API on :4000, web on :5173
```

Open http://localhost:5173 and sign in:

- as the **admin** you set in `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`, or
- as the **demo singer**: `singer@example.com` / `surtaal-demo-123` (created by `db:seed:demo`). This password is public: change it under **Settings → Email and password** before putting the app online.

On Windows (PowerShell) every command is the same. If you don't use Docker, put your Postgres/Supabase URL in `DATABASE_URL`.

### Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | API + worker + Telegram polling (single process) and the web app with hot reload |
| `npm run discover` | Run one discovery pass now, from the terminal |
| `npm run extract -- ./poster.jpg` | Try the extraction engine on a local poster/PDF/text file (no database writes) |
| `npm test` | API unit + integration tests (needs Postgres; see below) and web component tests |
| `npm run test:e2e` | Playwright end-to-end tests against the running dev servers |
| `npm run typecheck` | Type-check every package |
| `npm run build` | Production build (API bundle in `apps/api/dist`, web in `apps/web/dist`) |

### Tests

- API tests use a real Postgres database at `TEST_DATABASE_URL`, which defaults to `postgres://surtaal:surtaal@localhost:5432/surtaal_test`. The Docker setup creates this database automatically. **The test database is wiped on every run.**
- End-to-end tests: start `npm run dev`, run `npx playwright install chromium` once, then run `npm run test:e2e`.

Current suite: 93 API tests (parsing, extraction and grounding on the real poster, QR decoding, prompt-injection hygiene, SSRF, image handling, dedupe, matching, auth/CSRF, pipeline, feed filters, reminders and dispatch, discovery with robots.txt, Telegram bot), 6 web component tests, and 4 Playwright runs (desktop and mobile).

---

## Architecture in one page

```
            ┌───────────── sources ──────────────┐
 Brave/SerpApi  YouTube  RSS  Websites  Telegram channels      Web uploads  Telegram bot
            └──────────────┬─────────────────────┘                  │            │
                    discovery runner (pg-boss cron)                 │            │
                           │  candidates                            ▼            ▼
                           └────────────► source_announcements (idempotent by content hash)
                                                     │  process-announcement job (retries)
                       fetch page (SSRF-safe, robots) → poster → AI vision / OCR → validate + ground
                                                     │
                                duplicate check → create / merge / send to review
                                                     │
                           match every user → new-match alerts → hourly reminder planner
                                                     │
                                   dispatcher (every minute) → in-app · Telegram · email
```

- **Monorepo**: `packages/shared` (zod contracts, enums, formatting), `apps/api` (Express 5, Drizzle ORM, pg-boss, grammY, Gemini SDK), `apps/web` (React 19, Vite, Tailwind 4, Radix primitives, TanStack Query).
- **One database** (Postgres) holds the data, the job queue (pg-boss) and the posters (re-encoded WebP in a `bytea` table), so the MVP needs no Redis and no object storage.
- Single process by default (`RUN_WORKER_IN_PROCESS=true`). Set it to `false` and run `npm run start:worker` to split web and worker.

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · API reference: [docs/API.md](docs/API.md) · Deployment: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) · Integrations (Gemini, OCR, Telegram, email, search APIs): [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md)

## Project layout

```
apps/api/            REST API, workers, Telegram bot
  drizzle/           SQL migrations
  src/db/            schema, client, migrate, seed
  src/services/      extraction, ai, dedupe, matching, ingest pipeline, discovery, notifications, admin
  src/http/          middleware + routes
  src/telegram/      bot commands and submission handling
  test/              unit + integration tests (real Postgres)
apps/web/            React app (pages, components, e2e)
packages/shared/     shared zod schemas, enums, geo data, formatting
docs/                architecture, API, deployment, integrations
```

## Reference competition

The seed adds **GenZ Sampurna Vande Mataram – Singing and Music Competition** with only the facts printed on the original poster (`apps/api/test/fixtures/genz-vande-mataram-poster.png`):

- Organiser: Nagarik Social Foundation
- Round 1: online video submission by 25 Dec 2026
- Round 2: 9–10 Jan 2027, offline at Fergusson College, Pune, or live on Google Meet
- Grand finale: 17 Jan 2027 at Bal Gandharva, Pune
- Total cash prizes: **INR 3,00,000** (the original brief said ₹30,00,000; the poster is the source)
- Contacts: both phone numbers and the email

Eligibility and the registration link are left empty, and the record is flagged as needing source verification.

**What the engine does with the real poster:** it decodes the QR code in the corner (https://vandemataram2027.org/college), reads that registration page, and merges everything into the seeded listing. From the page it adds the registration link, the organiser's second email, the age band for prizes and "free for a limited time (regular fee ₹500)". If two sources disagree on a stated fact, such as ₹3 lakh against ₹30 lakh, the existing value is kept and the conflict goes to the admin review queue.
