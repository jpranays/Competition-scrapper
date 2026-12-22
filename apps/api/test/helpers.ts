import { sql } from 'drizzle-orm';
import pino from 'pino';
import request from 'supertest';
import { emptyExtraction, type Extraction } from '@surtaal/shared';
import { createApp } from '../src/app';
import { loadEnv } from '../src/config/env';
import { createContext, type AppContext } from '../src/context';
import { createDb } from '../src/db/client';
import { runMigrations } from '../src/db/migrate';
import { seed } from '../src/db/seed';
import { registerJobHandlers } from '../src/jobs/handlers';
import { InlineQueue } from '../src/jobs/queue';
import type { AiExtractRequest, AiProvider } from '../src/services/ai/provider';
import type { EmailSender, OutgoingMessage, TelegramSender } from '../src/services/notifications/channels';

export const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgres://surtaal:surtaal@localhost:5432/surtaal_test';
export const ORIGIN = 'http://localhost:5173';
/** Fixed clock: 21 Dec 2026, 15:30 IST. */
export const NOW = new Date('2026-12-21T10:00:00Z');

export class ScriptedAi implements AiProvider {
  readonly name = 'scripted';
  readonly model = 'scripted-1';
  calls: AiExtractRequest[] = [];
  next: ((req: AiExtractRequest) => unknown) | null = null;
  async extract(req: AiExtractRequest) {
    this.calls.push(req);
    if (!this.next) throw new Error('ScriptedAi: no response configured');
    return { raw: this.next(req), model: this.model, durationMs: 5 };
  }
}

export class FakeTelegram implements TelegramSender {
  sent: { chatId: string; msg?: OutgoingMessage; html?: string }[] = [];
  files = new Map<string, Buffer>();
  async send(chatId: string, msg: OutgoingMessage) {
    this.sent.push({ chatId, msg });
  }
  async sendText(chatId: string, html: string) {
    this.sent.push({ chatId, html });
  }
  async downloadFile(fileId: string) {
    const data = this.files.get(fileId);
    if (!data) throw new Error('unknown file');
    return { data, path: `photos/${fileId}.jpg` };
  }
}

export class FakeEmail implements EmailSender {
  sent: { to: string; msg: OutgoingMessage }[] = [];
  async send(to: string, msg: OutgoingMessage) {
    this.sent.push({ to, msg });
  }
}

export interface TestEnv {
  ctx: AppContext;
  app: ReturnType<typeof createApp>;
  queue: InlineQueue;
  ai: ScriptedAi;
  telegram: FakeTelegram;
  email: FakeEmail;
  clock: { now: Date };
  close: () => Promise<void>;
}

export async function resetDatabase() {
  const h = createDb({ url: TEST_DB, max: 1 });
  await h.db.execute(sql`drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade;`);
  await h.close();
  await runMigrations({ url: TEST_DB });
}

export async function createTestEnv(opts: { withAi?: boolean; seed?: boolean; envOverrides?: Record<string, string> } = {}): Promise<TestEnv> {
  await resetDatabase();
  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DB,
    APP_URL: ORIGIN,
    LOG_LEVEL: 'silent',
    ADMIN_EMAILS: 'admin@example.com',
    MAX_USER_ACCOUNTS: '100',
    MAX_ADMIN_ACCOUNTS: '100',
    ALLOW_PRIVATE_FETCH: 'true',
    TELEGRAM_BOT_USERNAME: 'surtaal_test_bot',
    ...opts.envOverrides,
  });
  const queue = new InlineQueue({ autoRun: true, throwOnError: true });
  const ai = new ScriptedAi();
  const telegram = new FakeTelegram();
  const email = new FakeEmail();
  const clock = { now: NOW };
  const ctx = createContext(env, queue, { ai: opts.withAi ? ai : null, telegram, email, logger: pino({ level: 'silent' }), now: () => clock.now });
  await registerJobHandlers(ctx);
  if (opts.seed !== false) await seed(ctx.db, {});
  const app = createApp(ctx);
  return { ctx, app, queue, ai, telegram, email, clock, close: () => ctx.dbHandle.close() };
}

/** A supertest agent that keeps cookies and sends the allowed Origin. */
export function agent(app: TestEnv['app']) {
  const a = request.agent(app);
  return {
    get: (url: string) => a.get(url).set('Origin', ORIGIN),
    post: (url: string) => a.post(url).set('Origin', ORIGIN),
    put: (url: string) => a.put(url).set('Origin', ORIGIN),
    patch: (url: string) => a.patch(url).set('Origin', ORIGIN),
    delete: (url: string) => a.delete(url).set('Origin', ORIGIN),
  };
}

export async function signUp(app: TestEnv['app'], email: string, displayName = 'Test Singer') {
  const a = agent(app);
  const res = await a.post('/api/auth/register').send({ email, password: 'a-strong-password', displayName });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return a;
}

export function aiExtraction(patch: (e: Extraction) => void): Extraction {
  const e = emptyExtraction();
  e.is_singing_opportunity = true;
  e.relevance_reason = 'Singing competition';
  e.overall_confidence = 0.9;
  patch(e);
  return e;
}

/** A small valid PNG (solid colour + bar) for upload tests. */
export async function makePoster(color = '#7c2d12', bar = '#fde68a') {
  const sharp = (await import('sharp')).default;
  return sharp({ create: { width: 600, height: 800, channels: 3, background: color } })
    .composite([{ input: Buffer.from(`<svg width="600" height="800"><rect x="0" y="300" width="600" height="120" fill="${bar}"/><circle cx="300" cy="150" r="80" fill="${bar}"/></svg>`) }])
    .png()
    .toBuffer();
}
