# Integrations

All integrations are optional and configured through environment variables in `apps/api/.env`. **Admin → Overview** shows which are connected.

## Gemini (AI poster understanding)

1. Create a key at https://aistudio.google.com/apikey.
2. Set `GEMINI_API_KEY`. The default model is `GEMINI_MODEL=gemini-3.5-flash`. Any Gemini model that accepts images and PDFs and supports structured JSON output will work; check https://ai.google.dev/gemini-api/docs/models for current names.
3. `GEMINI_EMBEDDING_MODEL=gemini-embedding-001` is used for semantic duplicate detection.

Try it without the database: `npm run extract -- ./poster.jpg`.

What's sent to Gemini: the poster/PDF/short video plus any accompanying text, wrapped as untrusted content. Every response is validated against the shared schema and grounded against the source text (see ARCHITECTURE.md). Each call is logged in Admin → Activity → AI extraction log.

## OCR fallback

`OCR_ENABLED=true` uses tesseract.js with `OCR_LANGS=eng+hin+mar`. The first run downloads the language data (about 30 MB) from the jsDelivr CDN and caches it. OCR is used when Gemini isn't configured or fails. Results go through the rule-based extractor, and confidence is capped at 55%.

## Telegram bot

1. Message [@BotFather](https://t.me/BotFather) → `/newbot` → copy the token.
2. Set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_BOT_USERNAME` (without the `@`).
3. **Local or single process:** `TELEGRAM_MODE=polling`. The bot runs inside `npm run dev`.
4. **Production:** `TELEGRAM_MODE=webhook`, `API_PUBLIC_URL=https://your-api.example`, `TELEGRAM_WEBHOOK_SECRET=<random string>`. The webhook is registered automatically on start.
5. Users connect from **Settings → Telegram → Connect Telegram**. This opens `t.me/<bot>?start=<one-time code>` (valid for 30 minutes).

Commands: `/start`, `/help`, `/latest`, `/saved`, `/deadlines`, `/preferences`, `/submit`. Users can forward photos, image documents, PDFs, short videos (≤ 15 MB), links and channel posts. The bot replies with what it read and a ⭐ Save button. Submissions are rate-limited to 20 per chat per hour.

**Monitoring public channels:** add the bot as an **admin** of the channel (Telegram only delivers channel posts to admin bots), then in Admin → Sources → Telegram channels set `{ "channelIds": ["-100…"] }`. You can also use `"@channelname"`.

## Email (SMTP)

Any SMTP provider works (Resend, Brevo, Amazon SES, Zoho, or a Gmail app password for testing). Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` and `EMAIL_FROM`. Users opt in under Settings → Notifications.

## Web search

- **Brave Search API** (`BRAVE_SEARCH_API_KEY`): https://api-dashboard.search.brave.com. Searches are restricted to India and the past month.
- **SerpApi** (`SERPAPI_API_KEY`): https://serpapi.com. Google results (India, past month). Budget: 250 searches a month.
- **Serper** (`SERPER_API_KEY`): https://serper.dev. Google results (India, past month). Budget: 2,500 searches once, spread over 150 days.
- **Tavily** (`TAVILY_API_KEY`): https://app.tavily.com. General web search (India, past month). Budget: 1,000 basic searches a month.
- **Exa** (`EXA_API_KEY`): https://dashboard.exa.ai. Search by meaning (past 60 days). Budget: $10 of credit a month.

Each search query runs on **one** provider (`services/discovery/web-search.ts`):
- Local and Indian-language queries prefer Google (Serper, SerpApi); broad English queries prefer Tavily and Exa.
- Providers that recently returned more relevant results are preferred, and a query moves to a different provider next time.
- Each allowance is spread evenly over the days left, keeping 5% unspent. Usage is recorded in `search_usage` and shown in the admin Sources page. Searches made outside the app are not counted.
- If a provider fails or its allowance is used up, the next one takes over. Queries nobody has allowance for run first next time.
- Automatically found contests that need singers to attend outside India, or that only accept residents of another country, are skipped (`services/discovery/region.ts`). Online contests open to everyone are kept, and so is anything a user submits.
- Budgets are set in `services/discovery/search-providers.ts`; change them there if you move to a paid plan.
- Google's Custom Search JSON API is closed to new customers and will be discontinued on 1 Jan 2027, so it is deliberately not used.

Keywords are managed in Admin → Sources & keywords (English, Hindi, Marathi, Tamil, Telugu, Kannada and Bengali are seeded). Each run uses the least recently used `maxQueriesPerRun` keywords (Admin → Settings) to control API cost.

## YouTube Data API v3

Enable "YouTube Data API v3" in Google Cloud and create an API key (`YOUTUBE_API_KEY`). Each search costs 100 quota units and the default quota is 10,000 per day. The adapter caps queries per run (`config.maxQueries`, default 4).

## RSS feeds and websites

Admin → Sources → Configure:

- RSS: `{ "feeds": ["https://example.org/events/feed.xml"] }`
- Websites: `{ "urls": ["https://academy.example/events"], "maxLinksPerPage": 10 }`

For websites, the page is read if it's relevant, and same-site links that look like competitions are followed. `robots.txt` is respected, each host is limited to one request every 1.5 seconds, and requests identify themselves with `DISCOVERY_USER_AGENT`.

## Instagram and Facebook

Instagram and Facebook prohibit automated collection without permission, and their official APIs only cover accounts you manage. Facebook public page content also requires Meta app review. SurTaal therefore:

- never fetches Instagram/Facebook URLs;
- lets users submit the post link **with a screenshot** (web) or **forward the post** to the Telegram bot. The image is read and the link is kept as the original source;
- picks up public captions that search engines have indexed, through Brave or SerpApi.

If you later get Meta API access (for example, for pages you manage), add a pull adapter for it. The admin Sources page already lists these as "Receives forwards", so nobody is misled about what is connected.

## WhatsApp (future)

The notification layer is channel-based (`services/notifications/channels.ts`). WhatsApp Cloud API delivery would be a new `channel` value plus a sender. It needs a verified Meta business number and approved message templates for proactive alerts.
