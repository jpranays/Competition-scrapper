import type { RequestHandler } from 'express';
import { webhookCallback } from 'grammy';
import { loadEnv } from './config/env';
import { createContext } from './context';
import { createApp } from './app';
import { PgBossQueue } from './jobs/queue';
import { registerJobHandlers, scheduleRecurringJobs } from './jobs/handlers';
import { createLogger } from './lib/logger';
import { runMigrations } from './db/migrate';
import { BOT_COMMANDS, createBot } from './telegram/bot';
import { refreshSourceHealth } from './services/discovery/runner';

async function main() {
  const env = loadEnv();
  const logger = createLogger(env.LOG_LEVEL, env.NODE_ENV === 'development');
  await runMigrations(env.DATABASE_URL, env.DATABASE_SSL);

  const queue = new PgBossQueue(env.DATABASE_URL, logger, env.DATABASE_SSL);
  const ctx = createContext(env, queue, { logger });
  // The web process always needs to enqueue jobs; it also runs workers in single-process mode.
  await queue.start();

  let bot: ReturnType<typeof createBot> | null = null;
  let webhook: RequestHandler | undefined;
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_MODE !== 'off') {
    bot = createBot(ctx, env.TELEGRAM_BOT_TOKEN);
    if (env.TELEGRAM_MODE === 'webhook') {
      if (!env.API_PUBLIC_URL || !env.TELEGRAM_WEBHOOK_SECRET) throw new Error('Webhook mode needs API_PUBLIC_URL and TELEGRAM_WEBHOOK_SECRET');
      webhook = webhookCallback(bot, 'express', { secretToken: env.TELEGRAM_WEBHOOK_SECRET }) as unknown as RequestHandler;
    }
  }

  const app = createApp(ctx, { telegramWebhook: webhook });
  const server = app.listen(env.PORT, () => logger.info(`API listening on :${env.PORT}`));

  if (env.RUN_WORKER_IN_PROCESS) {
    await registerJobHandlers(ctx);
    await scheduleRecurringJobs(ctx);
    logger.info('background workers running in-process');
  }
  await refreshSourceHealth(ctx);

  if (bot) {
    await bot.api.setMyCommands(BOT_COMMANDS).catch((err) => logger.warn({ err }, 'setMyCommands failed'));
    if (env.TELEGRAM_MODE === 'webhook') {
      await bot.api.setWebhook(`${env.API_PUBLIC_URL}/api/telegram/webhook`, { secret_token: env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ['message', 'callback_query', 'channel_post'] });
      logger.info('telegram webhook registered');
    } else if (env.RUN_WORKER_IN_PROCESS) {
      // Long polling runs in exactly one process: here in single-process mode, otherwise in the worker.
      void bot.start({ allowed_updates: ['message', 'callback_query', 'channel_post'], onStart: (me) => logger.info(`telegram bot @${me.username} polling`) });
    }
  }

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'shutting down');
    server.close();
    await bot?.stop().catch(() => undefined);
    await ctx.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
