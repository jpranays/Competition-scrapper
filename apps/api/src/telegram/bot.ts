import crypto from 'node:crypto';
import type { Logger } from 'pino';
import { Bot, InlineKeyboard, type Context } from 'grammy';
import { and, eq, gte, isNull, sql } from 'drizzle-orm';
import { formatInrCompact, formatIsoDate, PARTICIPATION_STATUS_LABELS, SINGING_STYLE_LABELS } from '@surtaal/shared';
import type { AppContext } from '../context';
import { discoverySources, userPreferences, users } from '../db/schema';
import { appLink, publicUrl } from '../lib/links';
import { listOpportunities } from '../services/competitions/read';
import { channelIds } from '../services/discovery/adapters';
import { createAnnouncement, platformForUrl } from '../services/ingest/pipeline';
import { escapeHtml } from '../services/notifications/channels';
import { updateTracking } from '../services/tracking';
import { UnsupportedMediaError } from '../services/assets';

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const URL_RE = /https?:\/\/[^\s<>"']+/i;

/** Per-chat rate limit for submissions (in-memory; fine for a single bot process). */
class ChatLimiter {
  private readonly hits = new Map<string, number[]>();
  constructor(private readonly max: number, private readonly windowMs: number) {}
  allow(chatId: string) {
    const now = Date.now();
    const recent = (this.hits.get(chatId) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.max) return false;
    recent.push(now);
    this.hits.set(chatId, recent);
    return true;
  }
}

const HELP = (brand: string) =>
  [
    `<b>${escapeHtml(brand)}</b> finds singing competitions and auditions for you.`,
    '',
    '<b>Send me</b> a poster image, a PDF, a forwarded post, or a link (Instagram, website, YouTube…) and I will read it and add it to your dashboard.',
    'For Instagram/Facebook links, also send a screenshot of the poster — I can’t open those pages myself.',
    '',
    '/latest – best current matches',
    '/deadlines – registration deadlines for what you’re tracking',
    '/saved – your saved opportunities',
    '/preferences – your matching preferences',
    '/submit – how to submit an opportunity',
    '/help – this message',
  ].join('\n');

export function createBot(app: AppContext, token: string, botInfo?: ConstructorParameters<typeof Bot>[1] extends infer O ? (O extends { botInfo?: infer B } ? B : never) : never): Bot {
  const bot = new Bot(token, botInfo ? { botInfo } : undefined);
  const limiter = new ChatLimiter(20, 60 * 60_000);
  const brand = app.env.BRAND_NAME;

  const linkedUser = async (chatId: number | string) =>
    app.db.query.users.findFirst({ where: and(eq(users.telegramChatId, String(chatId)), isNull(users.disabledAt)) });

  const requireLinked = async (c: Context) => {
    const u = c.chat ? await linkedUser(c.chat.id) : null;
    if (!u) {
      await c.reply(`Link your ${brand} account first: open <b>Settings → Telegram</b> in the web app and tap “Connect Telegram”.`, { parse_mode: 'HTML' });
      return null;
    }
    return u;
  };

  bot.command('start', async (c) => {
    const code = c.match?.trim();
    if (code) {
      const u = await app.db.query.users.findFirst({ where: and(eq(users.telegramLinkCode, code), gte(users.telegramLinkCodeExpiresAt, new Date())) });
      if (!u) return void (await c.reply('This link has expired. Generate a new one from Settings → Telegram.'));
      // A chat can belong to only one account.
      await app.db.update(users).set({ telegramChatId: null }).where(eq(users.telegramChatId, String(c.chat.id)));
      await app.db
        .update(users)
        .set({ telegramChatId: String(c.chat.id), telegramUsername: c.from?.username ?? null, telegramLinkCode: null, telegramLinkCodeExpiresAt: null })
        .where(eq(users.id, u.id));
      return void (await c.reply(`✅ Connected to <b>${escapeHtml(u.displayName)}</b>. You'll get new matches and deadline reminders here.\n\n${HELP(brand)}`, { parse_mode: 'HTML' }));
    }
    const u = await linkedUser(c.chat.id);
    await c.reply(u ? `Welcome back, ${escapeHtml(u.displayName)}!\n\n${HELP(brand)}` : `👋 Welcome!\n\n${HELP(brand)}\n\nTo get personal alerts, connect your account from Settings → Telegram in the web app.`, { parse_mode: 'HTML' });
  });

  bot.command('help', (c) => c.reply(HELP(brand), { parse_mode: 'HTML' }));
  bot.command('submit', (c) =>
    c.reply('Send a poster photo, a PDF, forward a post, or paste a link. Add any caption text you have — I keep the original link for verification.'),
  );

  const sendList = async (c: Context, view: 'relevant' | 'saved' | 'closing_soon' | 'tracking', title: string, sort: 'relevance' | 'deadline') => {
    const u = await requireLinked(c);
    if (!u) return;
    const res = await listOpportunities(
      app.db,
      u.id,
      { view, sort, cities: [], states: [], styles: [], modes: [], fee: 'any', verification: 'any', eligibleOnly: view === 'relevant', includeClosed: false, page: 1, pageSize: 8 },
      app.today(),
      app.now(),
    );
    if (res.items.length === 0) return void (await c.reply(view === 'saved' ? 'Nothing saved yet.' : 'Nothing here right now — I’ll message you when something new turns up.'));
    const lines = res.items.map((o, i) => {
      const meta = [
        o.registrationDeadline ? `⏳ ${formatIsoDate(o.registrationDeadline)}` : null,
        o.city ?? (o.mode === 'online' ? 'Online' : null),
        o.totalPrizeInr ? `🏆 ${formatInrCompact(o.totalPrizeInr)}` : null,
        o.match ? `${o.match.score}% match` : null,
        o.tracking && o.tracking.status !== 'none' ? PARTICIPATION_STATUS_LABELS[o.tracking.status] : null,
      ].filter(Boolean);
      const link = (url: string | null, label: string) => (url ? `<a href="${escapeHtml(url)}">${label}</a>` : null);
      const links = [link(publicUrl(o.primarySourceUrl), '🔗 Original post'), link(appLink(app.env.APP_URL, `/opportunities/${o.id}`), '🔎 Details')].filter(Boolean);
      return [`${i + 1}. <b>${escapeHtml(o.title)}</b>`, escapeHtml(meta.join(' · ')), links.join('  ')].filter(Boolean).join('\n');
    });
    await c.reply(`<b>${title}</b>\n\n${lines.join('\n\n')}`, { parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
  };

  bot.command('latest', (c) => sendList(c, 'relevant', 'Your best current matches', 'relevance'));
  bot.command('saved', (c) => sendList(c, 'saved', 'Saved opportunities', 'deadline'));
  bot.command('deadlines', (c) => sendList(c, 'tracking', 'Upcoming deadlines', 'deadline'));

  bot.command('preferences', async (c) => {
    const u = await requireLinked(c);
    if (!u) return;
    const p = await app.db.query.userPreferences.findFirst({ where: eq(userPreferences.userId, u.id) });
    const lines = [
      `<b>Places:</b> ${escapeHtml([...(p?.preferredCities ?? []), ...(p?.preferredStates ?? [])].join(', ') || (p?.allIndia ? 'All India' : 'Not set'))}${p?.onlineOnly ? ' (online only)' : ''}`,
      `<b>Styles:</b> ${p?.allStyles || !p?.styles.length ? 'All singing styles' : p.styles.map((s) => SINGING_STYLE_LABELS[s]).join(', ')}`,
      `<b>Fees:</b> ${p?.feePreference === 'free_only' ? 'Free only' : 'Any'}`,
      p?.minPrizeInr ? `<b>Min prize:</b> ${formatInrCompact(p.minPrizeInr)}` : null,
    ].filter(Boolean);
    const settings = appLink(app.env.APP_URL, '/settings');
    await c.reply(`${lines.join('\n')}\n\nChange these in the web app, under Settings.`, {
      parse_mode: 'HTML',
      ...(settings ? { reply_markup: new InlineKeyboard().url('⚙️ Open settings', settings) } : {}),
    });
  });

  bot.callbackQuery(/^save:([0-9a-f-]{36})$/, async (c) => {
    const u = c.chat ? await linkedUser(c.chat.id) : null;
    if (!u) return void (await c.answerCallbackQuery({ text: 'Connect your account in Settings → Telegram first', show_alert: true }));
    try {
      await updateTracking(app, u.id, c.match[1]!, { saved: true });
      await c.answerCallbackQuery({ text: '⭐ Saved — I’ll remind you before the deadline' });
    } catch {
      await c.answerCallbackQuery({ text: 'That opportunity is no longer available' });
    }
  });

  // Submissions: photos, documents, videos, links and forwarded text.
  bot.on('message', async (c) => {
    const msg = c.message;
    if (msg.text?.startsWith('/')) return; // unknown command
    const chatId = String(c.chat.id);
    if (!limiter.allow(chatId)) return void (await c.reply('You’ve sent a lot recently — please try again in a while.'));

    const text = [msg.text, msg.caption].filter(Boolean).join('\n').trim();
    const url = URL_RE.exec(text)?.[0] ?? msg.entities?.find((e) => e.type === 'text_link')?.url ?? msg.caption_entities?.find((e) => e.type === 'text_link')?.url ?? null;
    let fileId: string | null = null;
    let filename: string | null = null;
    if (msg.photo?.length) fileId = msg.photo.at(-1)!.file_id;
    else if (msg.document && /^(image\/|application\/pdf)/.test(msg.document.mime_type ?? '')) {
      fileId = msg.document.file_id;
      filename = msg.document.file_name ?? null;
    } else if (msg.video && (msg.video.file_size ?? 0) <= MAX_FILE_BYTES) fileId = msg.video.file_id;
    else if (msg.document || msg.video) return void (await c.reply('I can read images, PDFs and short videos (under 15 MB). Please send a screenshot of the poster.'));

    if (!fileId && !url && text.length < 30) return void (await c.reply(HELP(brand), { parse_mode: 'HTML' }));

    const origin = msg.forward_origin;
    const forwardedFrom = origin?.type === 'channel' ? origin.chat.username : origin?.type === 'user' ? origin.sender_user.username : null;
    const forwardedUrl = origin?.type === 'channel' && origin.chat.username ? `https://t.me/${origin.chat.username}/${origin.message_id}` : null;

    try {
      const media = fileId ? await app.telegram!.downloadFile(fileId, MAX_FILE_BYTES) : null;
      const u = await linkedUser(chatId);
      const sourceUrl = url ?? forwardedUrl;
      const res = await createAnnouncement(app, {
        platform: sourceUrl ? (platformForUrl(sourceUrl) ?? 'telegram') : 'telegram',
        url: sourceUrl,
        text: [text, forwardedFrom ? `(forwarded from @${forwardedFrom})` : null].filter(Boolean).join('\n') || null,
        media: media ? { data: media.data, filename: filename ?? media.path.split('/').pop() } : null,
        submittedVia: 'telegram',
        submittedByUserId: u?.id ?? null,
        replyChatId: chatId,
      });
      await c.reply(res.duplicate ? 'I’ve already seen this one — check /latest or your dashboard.' : '🔍 Got it — reading the announcement…');
    } catch (err) {
      app.logger.warn({ err }, 'telegram submission failed');
      await c.reply(err instanceof UnsupportedMediaError ? err.message : 'Sorry, I couldn’t process that. Please try a screenshot of the poster.');
    }
  });

  // Public channels where the bot is an admin (permitted way to monitor Telegram channels).
  bot.on('channel_post', async (c) => {
    const post = c.channelPost;
    const sources = await app.db.select().from(discoverySources).where(and(eq(discoverySources.type, 'telegram_channel'), eq(discoverySources.enabled, true)));
    const source = sources.find((s) => channelIds(s.config).includes(String(post.chat.id)) || (post.chat.username && channelIds(s.config).includes(`@${post.chat.username}`)));
    if (!source) return;
    const text = [post.text, post.caption].filter(Boolean).join('\n');
    const fileId = post.photo?.at(-1)?.file_id ?? (post.document && /^(image\/|application\/pdf)/.test(post.document.mime_type ?? '') ? post.document.file_id : null);
    if (!fileId && text.length < 30) return;
    try {
      const media = fileId ? await app.telegram!.downloadFile(fileId, MAX_FILE_BYTES) : null;
      await createAnnouncement(app, {
        platform: 'telegram',
        url: post.chat.username ? `https://t.me/${post.chat.username}/${post.message_id}` : null,
        text: text || null,
        media: media ? { data: media.data } : null,
        sourceId: source.id,
        submittedVia: 'discovery',
        publishedAt: new Date(post.date * 1000),
      });
      await app.db.update(discoverySources).set({ lastRunAt: new Date(), lastSuccessAt: new Date(), totalCandidates: sql`${discoverySources.totalCandidates} + 1` }).where(eq(discoverySources.id, source.id));
    } catch (err) {
      app.logger.warn({ err, chat: post.chat.id }, 'channel post ingestion failed');
    }
  });

  bot.catch((err) => app.logger.error({ err: err.error, update: err.ctx.update.update_id }, 'telegram bot error'));
  return bot;
}

export const BOT_COMMANDS = [
  { command: 'latest', description: 'Best current matches' },
  { command: 'deadlines', description: 'Deadlines for what you track' },
  { command: 'saved', description: 'Saved opportunities' },
  { command: 'preferences', description: 'Your matching preferences' },
  { command: 'submit', description: 'How to submit an opportunity' },
  { command: 'help', description: 'Help' },
];

const UPDATES = ['message', 'callback_query', 'channel_post'] as const;

/** Only the summary: the full error object contains the bot token and the webhook secret. */
const reason = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Telegram accepts only A-Z a-z 0-9 _ - in the secret, while generated secrets are often base64. */
export const webhookSecret = (configured: string) => crypto.createHash('sha256').update(configured).digest('hex');

export async function publishCommands(bot: Bot, logger: Logger): Promise<void> {
  await bot.api.setMyCommands(BOT_COMMANDS).catch((err: unknown) => logger.warn({ err: reason(err) }, 'telegram command menu not updated'));
}

/** Point Telegram at this server. Retried in the background, so a Telegram problem never stops the website. */
export async function registerWebhook(bot: Pick<Bot, 'api'>, url: string, secret: string, logger: Logger, retryMs = 30_000): Promise<void> {
  try {
    await bot.api.setWebhook(url, { secret_token: secret, allowed_updates: UPDATES });
    logger.info('telegram webhook registered');
  } catch (err) {
    logger.error({ err: reason(err) }, `telegram webhook not registered; retrying in ${retryMs / 1000}s`);
    setTimeout(() => void registerWebhook(bot, url, secret, logger, retryMs), retryMs).unref();
  }
}

/**
 * Start long polling in the background. A failure here (for example a second copy of the app using the
 * same bot token) must not take down the website, so it is logged and retried.
 */
export function startPolling(bot: Bot, logger: Logger, retryMs = 30_000): void {
  bot
    .start({
      allowed_updates: UPDATES,
      onStart: (me) => logger.info(`telegram bot @${me.username} polling`),
    })
    .catch((err: unknown) => {
      logger.error({ err: reason(err) }, `telegram polling stopped; retrying in ${retryMs / 1000}s`);
      setTimeout(() => startPolling(bot, logger, retryMs), retryMs).unref();
    });
}
