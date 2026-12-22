import { z } from 'zod';

const bool = (def: boolean) =>
  z
    .enum(['true', 'false', '1', '0', 'yes', 'no', ''])
    .optional()
    .transform((v) => (v === undefined || v === '' ? def : ['true', '1', 'yes'].includes(v)));

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? v.trim() : undefined));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DATABASE_SSL: bool(false),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).default(10),

  /** Public URL of the web app (used for links in notifications and CORS). */
  APP_URL: z.preprocess((v) => (v === '' ? undefined : v), z.url().default('http://localhost:5173')),
  CORS_ORIGINS: optionalString,
  COOKIE_SECURE: bool(false),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  ADMIN_EMAILS: optionalString,
  /** How many active accounts may exist. Sign-up closes once these are reached. */
  MAX_USER_ACCOUNTS: z.coerce.number().int().min(0).default(1),
  MAX_ADMIN_ACCOUNTS: z.coerce.number().int().min(0).default(1),
  BRAND_NAME: z.string().default('SurTaal'),

  RUN_WORKER_IN_PROCESS: bool(true),

  GEMINI_API_KEY: optionalString,
  GEMINI_MODEL: z.string().default('gemini-3.5-flash'),
  GEMINI_EMBEDDING_MODEL: z.string().default('gemini-embedding-001'),
  AI_TIMEOUT_MS: z.coerce.number().int().default(60_000),

  OCR_ENABLED: bool(false),
  OCR_LANGS: z.string().default('eng+hin+mar'),

  TELEGRAM_BOT_TOKEN: optionalString,
  TELEGRAM_BOT_USERNAME: optionalString,
  TELEGRAM_MODE: z.enum(['polling', 'webhook', 'off']).default('polling'),
  TELEGRAM_WEBHOOK_SECRET: optionalString,
  API_PUBLIC_URL: optionalString,

  SMTP_HOST: optionalString,
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_SECURE: bool(false),
  SMTP_USER: optionalString,
  SMTP_PASS: optionalString,
  EMAIL_FROM: optionalString,

  BRAVE_SEARCH_API_KEY: optionalString,
  SERPAPI_API_KEY: optionalString,
  SERPER_API_KEY: optionalString,
  TAVILY_API_KEY: optionalString,
  EXA_API_KEY: optionalString,
  YOUTUBE_API_KEY: optionalString,

  DISCOVERY_USER_AGENT: z.string().default('SurTaalBot/0.1 (+https://github.com/jpranays/surtaal; singing-opportunity discovery)'),
  FETCH_TIMEOUT_MS: z.coerce.number().int().default(15_000),
  FETCH_MAX_BYTES: z.coerce.number().int().default(8 * 1024 * 1024),
  /** Allow fetching private-network hosts. Only for local testing; never enable in production. */
  ALLOW_PRIVATE_FETCH: bool(false),
  UPLOAD_MAX_BYTES: z.coerce.number().int().default(10 * 1024 * 1024),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const env = parsed.data;
  // Render sets this automatically, so the Telegram webhook needs no manual address.
  env.API_PUBLIC_URL ??= source.RENDER_EXTERNAL_URL || undefined;
  if (env.NODE_ENV === 'production' && env.ALLOW_PRIVATE_FETCH) {
    throw new Error('ALLOW_PRIVATE_FETCH must not be enabled in production');
  }
  return env;
}

/** Which optional integrations are configured — surfaced honestly in the UI. */
export function integrationStatus(env: Env) {
  return {
    gemini: Boolean(env.GEMINI_API_KEY),
    ocr: env.OCR_ENABLED,
    telegram: Boolean(env.TELEGRAM_BOT_TOKEN) && env.TELEGRAM_MODE !== 'off',
    email: Boolean(env.SMTP_HOST && env.EMAIL_FROM),
    braveSearch: Boolean(env.BRAVE_SEARCH_API_KEY),
    serpApi: Boolean(env.SERPAPI_API_KEY),
    serper: Boolean(env.SERPER_API_KEY),
    tavily: Boolean(env.TAVILY_API_KEY),
    exa: Boolean(env.EXA_API_KEY),
    youtube: Boolean(env.YOUTUBE_API_KEY),
  };
}
export type IntegrationStatus = ReturnType<typeof integrationStatus>;
