import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { sql } from 'drizzle-orm';
import type { AppContext } from './context';
import { authenticate, errorHandler, limiters, originCheck } from './http/middleware';
import { adminRoutes } from './http/routes/admin';
import { assetRoutes } from './http/routes/assets';
import { authRoutes } from './http/routes/auth';
import { meRoutes } from './http/routes/me';
import { opportunityRoutes } from './http/routes/opportunities';
import { submissionRoutes } from './http/routes/submissions';
import { getSettings } from './services/settings';
import { signUpOpen } from './services/users';

export function createApp(ctx: AppContext, opts: { telegramWebhook?: express.RequestHandler } = {}): Express {
  const app = express();
  app.disable('x-powered-by');
  if (ctx.env.TRUST_PROXY) app.set('trust proxy', ctx.env.TRUST_PROXY);

  const origins = [ctx.env.APP_URL, ...(ctx.env.CORS_ORIGINS?.split(',').map((s) => s.trim()) ?? [])].filter(Boolean);
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], imgSrc: ["'self'"], frameAncestors: ["'none'"] } }, crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cors({ origin: origins, credentials: true }));
  if (ctx.env.NODE_ENV !== 'test') {
    app.use(
      pinoHttp({
        logger: ctx.logger,
        autoLogging: { ignore: (req) => req.url === '/api/health' },
        serializers: { req: (req) => ({ method: req.method, url: req.url }), res: (res) => ({ statusCode: res.statusCode }) },
        customSuccessMessage: (req, res, ms) => `${req.method} ${req.url} ${res.statusCode} ${Math.round(ms)}ms`,
      }),
    );
  }

  // Telegram webhook must see the raw update before our JSON limits/CSRF checks.
  if (opts.telegramWebhook) app.post('/api/telegram/webhook', express.json({ limit: '1mb' }), opts.telegramWebhook);

  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  app.use('/api', limiters.api);
  app.use('/api', originCheck(origins));
  app.use('/api', authenticate(ctx));

  app.get('/api/health', async (_req, res) => {
    try {
      await ctx.db.execute(sql`select 1`);
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });

  /** Public config for the web app: branding and which integrations are really connected. */
  app.get('/api/config', async (_req, res) => {
    const settings = await getSettings(ctx.db, ctx.env.BRAND_NAME);
    res.json({
      brandName: settings.brandName,
      brandTagline: settings.brandTagline,
      integrations: ctx.integrations,
      telegramBotUsername: ctx.env.TELEGRAM_BOT_USERNAME ?? null,
      signUpOpen: await signUpOpen(ctx),
    });
  });

  app.use('/api/auth', authRoutes(ctx));
  app.use('/api/me', meRoutes(ctx));
  app.use('/api/opportunities', opportunityRoutes(ctx));
  app.use('/api/submissions', submissionRoutes(ctx));
  app.use('/api/assets', assetRoutes(ctx));
  app.use('/api/admin', adminRoutes(ctx));

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(errorHandler(ctx));
  return app;
}
