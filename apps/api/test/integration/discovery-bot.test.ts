import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { eq } from 'drizzle-orm';
import type { Update } from 'grammy/types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { discoveryJobs, discoverySources, sourceAnnouncements, userCompetitions, users } from '../../src/db/schema';
import { runDiscovery } from '../../src/services/discovery/runner';
import { ADAPTERS } from '../../src/services/discovery/adapters';
import { createBot } from '../../src/telegram/bot';
import { createTelegramLinkCode } from '../../src/services/users';
import { createTestEnv, makePoster, signUp, type TestEnv } from '../helpers';

let t: TestEnv;
let server: http.Server;
let base: string;

const RSS = (b: string) => `<?xml version="1.0"?><rss version="2.0"><channel><title>Pune Events</title>
<item><title>Swaranjali Singing Competition 2027 – registrations open</title><link>${b}/events/swaranjali</link><description>Open singing competition for Bollywood and Marathi songs. Last date 15 January 2027. Finale 31 January 2027 at Yashwantrao Chavan Natyagruha, Pune. Call 9822012345.</description></item>
<item><title>Painting exhibition this weekend</title><link>${b}/events/painting</link><description>Art gallery show.</description></item>
</channel></rss>`;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url === '/robots.txt') return res.writeHead(200, { 'content-type': 'text/plain' }).end('User-agent: *\nDisallow: /private\n');
    if (req.url === '/feed.xml') return res.writeHead(200, { 'content-type': 'application/rss+xml' }).end(RSS(base));
    if (req.url === '/events/swaranjali')
      return res
        .writeHead(200, { 'content-type': 'text/html' })
        .end('<html><head><title>Swaranjali Singing Competition 2027</title></head><body><article><h1>Swaranjali Singing Competition 2027</h1><p>Bollywood &amp; Marathi singing competition. Age 16 to 40.</p><p>Last date 15 January 2027</p><p>Grand finale 31 January 2027 at Yashwantrao Chavan Natyagruha, Pune</p><p>Register: <a href="https://forms.gle/swaranjali">https://forms.gle/swaranjali</a></p><p>Contact 9822012345</p></article></body></html>');
    if (req.url === '/academy')
      return res.writeHead(200, { 'content-type': 'text/html' }).end(`<html><body><a href="${base}/events/swaranjali">Singing competition 2027</a><a href="${base}/private/comp">competition</a><a href="${base}/about">About</a></body></html>`);
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  t = await createTestEnv();
});
afterAll(async () => {
  await t.close();
  await new Promise<void>((r) => server.close(() => r()));
});

describe('discovery engine', () => {
  it('reports unconfigured sources honestly', async () => {
    const summary = await runDiscovery(t.ctx, 'manual');
    expect(summary.candidates).toBe(0);
    const brave = await t.ctx.db.query.discoverySources.findFirst({ where: eq(discoverySources.key, 'brave') });
    expect(brave!.health).toBe('not_configured');
    expect(brave!.healthDetail).toMatch(/BRAVE_SEARCH_API_KEY/);
    const ig = await t.ctx.db.query.discoverySources.findFirst({ where: eq(discoverySources.key, 'instagram') });
    expect(ig!.health).toBe('manual');
  });

  it('discovers from RSS and websites, extracts, dedupes across sources, and respects robots.txt', async () => {
    await t.ctx.db.update(discoverySources).set({ config: { feeds: [`${base}/feed.xml`] } }).where(eq(discoverySources.key, 'rss'));
    await t.ctx.db.update(discoverySources).set({ config: { urls: [`${base}/academy`, 'http://127.0.0.1:1/unreachable'] } }).where(eq(discoverySources.key, 'websites'));
    const summary = await runDiscovery(t.ctx, 'manual', ['rss', 'websites']);
    expect(summary.errors).toEqual([]);
    expect(summary.candidates).toBe(2); // one relevant RSS item + one academy link; painting & /private skipped
    const anns = await t.ctx.db.select().from(sourceAnnouncements).where(eq(sourceAnnouncements.submittedVia, 'discovery'));
    expect(anns.map((a) => a.status).sort()).toEqual(['linked', 'linked']);
    const comps = await t.ctx.db.query.competitions.findMany({ where: (c, { ilike }) => ilike(c.title, '%Swaranjali%') });
    expect(comps).toHaveLength(1); // same competition from feed and website merged
    const job = await t.ctx.db.query.discoveryJobs.findFirst({ where: eq(discoveryJobs.id, summary.jobId) });
    expect(job!.status).toBe('succeeded');
    const rss = await t.ctx.db.query.discoverySources.findFirst({ where: eq(discoverySources.key, 'rss') });
    expect(rss!.health).toBe('healthy');
  });

  it('isolates failing sources and tracks their health', async () => {
    const original = ADAPTERS.rss!.discover;
    ADAPTERS.rss!.discover = async () => {
      throw new Error('HTTP 503');
    };
    try {
      const summary = await runDiscovery(t.ctx, 'manual', ['rss', 'websites']);
      expect(summary.status).toBe('partial');
      expect(summary.errors).toEqual([{ source: 'rss', message: 'HTTP 503' }]);
      expect(summary.candidates).toBe(1); // websites still ran
      expect(summary.newAnnouncements).toBe(0); // already seen (idempotent ingestion)
      const rss = await t.ctx.db.query.discoverySources.findFirst({ where: eq(discoverySources.key, 'rss') });
      expect(rss).toMatchObject({ health: 'degraded', consecutiveFailures: 1, lastError: 'HTTP 503' });
    } finally {
      ADAPTERS.rss!.discover = original;
    }
  });
});

describe('telegram bot', () => {
  const botInfo = { id: 1, is_bot: true as const, supports_guest_queries: false, needs_inline_query_location: false, has_topics_enabled: false, allows_users_to_create_topics: false, has_topic_sidebar: false, can_manage_bots: false, supports_join_request_queries: false, first_name: 'SurTaal', username: 'surtaal_test_bot', can_join_groups: true, can_read_all_group_messages: false, supports_inline_queries: false, can_connect_to_business: false, has_main_web_app: false };
  let bot: ReturnType<typeof createBot>;
  const outgoing: { method: string; payload: Record<string, unknown> }[] = [];
  let updateId = 1;
  const msgBase = (text?: string) => ({ message_id: updateId, date: Math.floor(Date.now() / 1000), chat: { id: 777, type: 'private' as const, first_name: 'Meera' }, from: { id: 777, is_bot: false, first_name: 'Meera', username: 'meera' }, ...(text ? { text } : {}) });
  const send = (u: Omit<Update, 'update_id'>) => bot.handleUpdate({ update_id: updateId++, ...u } as Update);

  beforeAll(() => {
    bot = createBot(t.ctx, '123:TEST', botInfo);
    bot.api.config.use(async (_prev, method, payload) => {
      outgoing.push({ method, payload: payload as Record<string, unknown> });
      return { ok: true, result: true } as never;
    });
  });

  it('links an account with a one-time /start code', async () => {
    await signUp(t.app, 'meera@example.com', 'Meera');
    const u = (await t.ctx.db.query.users.findFirst({ where: eq(users.email, 'meera@example.com') }))!;
    const { code, url } = await createTelegramLinkCode(t.ctx, u.id);
    expect(url).toBe(`https://t.me/surtaal_test_bot?start=${code}`);
    await send({ message: { ...msgBase(`/start ${code}`), entities: [{ type: 'bot_command', offset: 0, length: 6 }] } });
    const linked = await t.ctx.db.query.users.findFirst({ where: eq(users.id, u.id) });
    expect(linked!.telegramChatId).toBe('777');
    expect(linked!.telegramLinkCode).toBeNull();
    expect(String(outgoing.at(-1)!.payload.text)).toMatch(/Connected/);
  });

  it('accepts a forwarded poster photo and replies with the extracted result', async () => {
    t.telegram.files.set('photo-1', await makePoster('#14532d', '#facc15'));
    await send({ message: { ...msgBase(), photo: [{ file_id: 'photo-1', file_unique_id: 'u1', width: 600, height: 800 }], caption: 'Open singing auditions in Pune! Last date 5 January 2027. Call 9988776655' } });
    expect(String(outgoing.at(-1)!.payload.text)).toMatch(/reading the announcement/);
    const reply = t.telegram.sent.at(-1)!;
    expect(reply.chatId).toBe('777');
    expect(reply.html).toMatch(/Deadline: 5 Jan 2027/);
    const ann = await t.ctx.db.query.sourceAnnouncements.findFirst({ where: eq(sourceAnnouncements.replyChatId, '777') });
    expect(ann!.submittedVia).toBe('telegram');
    expect(ann!.imageAssetId).not.toBeNull();
  });

  it('saves an opportunity from the inline button', async () => {
    const ann = await t.ctx.db.query.sourceAnnouncements.findFirst({ where: eq(sourceAnnouncements.replyChatId, '777') });
    const link = await t.ctx.db.query.competitionSources.findFirst({ where: (cs, { eq: e }) => e(cs.announcementId, ann!.id) });
    await send({ callback_query: { id: 'cb1', chat_instance: 'x', from: msgBase().from, message: { ...msgBase('x') }, data: `save:${link!.competitionId}` } as never });
    const u = (await t.ctx.db.query.users.findFirst({ where: eq(users.telegramChatId, '777') }))!;
    const uc = await t.ctx.db.query.userCompetitions.findFirst({ where: (x, { and, eq: e }) => and(e(x.userId, u.id), e(x.competitionId, link!.competitionId)) });
    expect(uc!.saved).toBe(true);
    expect(outgoing.at(-1)!.method).toBe('answerCallbackQuery');
    void userCompetitions;
  });

  it('answers /saved and /latest for linked users', async () => {
    await send({ message: { ...msgBase('/saved'), entities: [{ type: 'bot_command', offset: 0, length: 6 }] } });
    expect(String(outgoing.at(-1)!.payload.text)).toMatch(/Saved opportunities/);
    expect(String(outgoing.at(-1)!.payload.text)).not.toContain('localhost');

    await t.ctx.db.update(sourceAnnouncements).set({ url: 'https://www.instagram.com/p/poster1/' }).where(eq(sourceAnnouncements.replyChatId, '777'));
    t.ctx.env.APP_URL = 'https://surtaal.example.com';
    try {
      await send({ message: { ...msgBase('/saved'), entities: [{ type: 'bot_command', offset: 0, length: 6 }] } });
      const text = String(outgoing.at(-1)!.payload.text);
      expect(text).toContain('<a href="https://www.instagram.com/p/poster1/">🔗 Original post</a>');
      expect(text).toContain('<a href="https://surtaal.example.com/opportunities/');
    } finally {
      t.ctx.env.APP_URL = 'http://localhost:5173';
    }
    await send({ message: { ...msgBase('/help'), entities: [{ type: 'bot_command', offset: 0, length: 5 }] } });
    expect(String(outgoing.at(-1)!.payload.text)).toMatch(/\/deadlines/);
  });
});
