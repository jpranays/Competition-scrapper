# Deployment (Supabase + Render + Vercel)

The simplest reliable setup uses three managed services and no Redis.

## 1. Database: Supabase

1. Create a project (region: Mumbai `ap-south-1`).
2. Project Settings → Database → copy the **Session pooler** connection string (port 5432). Don't use the transaction pooler (6543): pg-boss needs session features.
3. Use it as `DATABASE_URL` with `DATABASE_SSL=true`.

Migrations run automatically when the API starts. To seed once from your machine:

```bash
DATABASE_URL=... DATABASE_SSL=true SEED_ADMIN_EMAIL=you@example.com SEED_ADMIN_PASSWORD='long-password' npm run db:seed
```

## 2. API and workers: Render

`render.yaml` describes one web service that runs the API, the background jobs and the Telegram webhook.

1. Push the repo to GitHub → Render → **New Blueprint** → select the repo.
2. Fill in the secret environment variables: `DATABASE_URL`, `APP_URL` (your Vercel URL), and any integration keys.
3. The Blueprint uses the free plan, which sleeps after 15 minutes without requests. Point an uptime monitor at `/api/health` every 10 minutes, or change `plan` to `starter`.

Splitting web and worker: set `RUN_WORKER_IN_PROCESS=false` on the web service and add a Background Worker with the same environment and start command `npm run start:worker -w apps/api`. Keep `TELEGRAM_MODE=webhook` so the bot is served by the web service.

Railway or Fly.io work the same way: build with `npm ci --include=dev && npm run build -w apps/api`, start with `npm run start -w apps/api`, and use `/api/health` as the health check.

## 3. Web app: Vercel

1. New Project → import the repo → **Root Directory: `apps/web`**.
2. Edit `apps/web/vercel.json` and replace `https://YOUR-API.onrender.com` with your API URL. The rewrite makes `/api/*` same-origin, so cookies stay first-party.
3. Deploy. Then set `APP_URL` on Render to the Vercel URL (needed for CSRF/CORS checks and links in notifications).

## Production checklist

- `NODE_ENV=production`, `COOKIE_SECURE=true`, `TRUST_PROXY=1`
- `ALLOW_PRIVATE_FETCH` is unset (startup refuses it in production)
- Admin account exists with a strong password (Settings → Email and password). Leave `ADMIN_EMAILS` empty once it does: anyone who registers with a listed address becomes admin
- The demo account's password has been changed
- Local copies use `TELEGRAM_MODE=off`: a second copy polling the same bot removes the production webhook
- Telegram webhook secret set; check Admin → Overview shows Telegram as connected
- Run discovery once from Admin → Overview → **Run now**, then check Admin → Activity
- Supabase backups enabled (daily on all plans; point-in-time recovery on Pro)
- Log drain or monitoring: logs are JSON (pino) on stdout; failed jobs are kept by pg-boss and shown in Admin → Overview → queues

## Job recovery

pg-boss jobs survive restarts. Announcement processing retries 3 times with backoff, and an item that still fails can be re-run from Admin → Activity → **Retry**. The reminder planner and dispatcher are idempotent: re-running them never duplicates an alert, because each alert's `dedupe_key` is unique.
