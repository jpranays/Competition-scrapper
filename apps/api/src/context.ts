import type { Logger } from 'pino';
import { integrationStatus, type Env } from './config/env';
import { createDb, type Db, type DbHandle } from './db/client';
import { dbConfig } from './db/config';
import type { JobQueue } from './jobs/queue';
import { createLogger } from './lib/logger';
import type { SafeFetchOptions } from './lib/safe-fetch';
import { GeminiProvider } from './services/ai/gemini';
import { createOcrEngine, type OcrEngine } from './services/ai/ocr';
import type { AiProvider } from './services/ai/provider';
import { ExtractionService } from './services/extraction/extraction-service';
import { createEmailSender, createTelegramSender, type EmailSender, type TelegramSender } from './services/notifications/channels';
import { todayInIndia } from '@surtaal/shared';

/** Everything services need, created once per process and passed explicitly (no globals). */
export interface AppContext {
  env: Env;
  db: Db;
  dbHandle: DbHandle;
  logger: Logger;
  queue: JobQueue;
  extraction: ExtractionService;
  telegram: TelegramSender | null;
  email: EmailSender | null;
  fetchOptions: SafeFetchOptions;
  integrations: ReturnType<typeof integrationStatus>;
  now: () => Date;
  today: () => string;
  close: () => Promise<void>;
}

export interface ContextOverrides {
  ai?: AiProvider | null;
  telegram?: TelegramSender | null;
  email?: EmailSender | null;
  logger?: Logger;
  now?: () => Date;
  dbHandle?: DbHandle;
}

export function createContext(env: Env, queue: JobQueue, overrides: ContextOverrides = {}): AppContext {
  const logger = overrides.logger ?? createLogger(env.LOG_LEVEL, env.NODE_ENV === 'development');
  const dbHandle = overrides.dbHandle ?? createDb(dbConfig(env), (err) => logger.warn({ err: err.message }, 'database connection lost; reconnecting on next query'));

  const ai: AiProvider | null =
    overrides.ai !== undefined
      ? overrides.ai
      : env.GEMINI_API_KEY
        ? new GeminiProvider({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL, embeddingModel: env.GEMINI_EMBEDDING_MODEL, timeoutMs: env.AI_TIMEOUT_MS })
        : null;

  let ocrPromise: Promise<OcrEngine | null> | null = null;
  const ocr = env.OCR_ENABLED
    ? () =>
        (ocrPromise ??= createOcrEngine(env.OCR_LANGS, logger).catch((err) => {
          logger.error({ err }, 'OCR engine failed to start');
          ocrPromise = null;
          return null;
        }))
    : null;

  const telegram =
    overrides.telegram !== undefined ? overrides.telegram : env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_MODE !== 'off' ? createTelegramSender(env.TELEGRAM_BOT_TOKEN) : null;
  const email =
    overrides.email !== undefined
      ? overrides.email
      : env.SMTP_HOST && env.EMAIL_FROM
        ? createEmailSender({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_SECURE, user: env.SMTP_USER, pass: env.SMTP_PASS, from: env.EMAIL_FROM, brandName: env.BRAND_NAME })
        : null;

  const now = overrides.now ?? (() => new Date());
  const integrations = integrationStatus(env);
  if (overrides.ai !== undefined) integrations.gemini = overrides.ai !== null;
  if (overrides.telegram !== undefined) integrations.telegram = overrides.telegram !== null;
  if (overrides.email !== undefined) integrations.email = overrides.email !== null;

  return {
    env,
    db: dbHandle.db,
    dbHandle,
    logger,
    queue,
    extraction: new ExtractionService({ ai, ocr, logger }),
    telegram,
    email,
    fetchOptions: {
      userAgent: env.DISCOVERY_USER_AGENT,
      timeoutMs: env.FETCH_TIMEOUT_MS,
      maxBytes: env.FETCH_MAX_BYTES,
      allowPrivate: env.ALLOW_PRIVATE_FETCH,
    },
    integrations,
    now,
    today: () => todayInIndia(now()),
    async close() {
      await queue.stop();
      if (ocrPromise) await (await ocrPromise)?.close();
      await dbHandle.close();
    },
  };
}
