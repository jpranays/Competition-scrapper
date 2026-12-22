import type { RequestHandler } from 'express';
import { webhookCallback } from 'grammy';
import { loadEnv } from './config/env';
import { createContext } from './context';
import { createApp } from './app';
import { PgBossQueue } from './jobs/queue';
import { registerJobHandlers, scheduleRecurringJobs } from './jobs/handlers';
import { createLogger } from './lib/logger';
import { dbConfig } from './db/config';
import { runMigrations } from './db/migrate';
import { createBot, publishCommands, registerWebhook, startPolling, webhookSecret } from './telegram/bot';
import { refreshSourceHealth } from './services/discovery/runner';

async function main() {
  const env = loadEnv();
  const logger = createLogger(env.LOG_LEVEL, env.NODE_ENV === 'development');
  await runMigrations(dbConfig(env));

  const queue = new PgBossQueue(dbConfig(env), logger);
  const ctx = createContext(env, queue, { logger });
  // The web process always needs to enqueue jobs; it also runs workers in single-process mode.
  await queue.start();

  let bot: ReturnType<typeof createBot> | null = null;
  let webhook: RequestHandler | undefined;
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_MODE !== 'off') {
    bot = createBot(ctx, env.TELEGRAM_BOT_TOKEN);
    if (env.TELEGRAM_MODE === 'webhook') {
      if (!env.API_PUBLIC_URL || !env.TELEGRAM_WEBHOOK_SECRET) throw new Error('Webhook mode needs API_PUBLIC_URL and TELEGRAM_WEBHOOK_SECRET');
      webhook = webhookCallback(bot, 'express', { secretToken: webhookSecret(env.TELEGRAM_WEBHOOK_SECRET) }) as unknown as RequestHandler;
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
    void publishCommands(bot, logger);
    if (env.TELEGRAM_MODE === 'webhook') {
      void registerWebhook(bot, `${env.API_PUBLIC_URL}/api/telegram/webhook`, webhookSecret(env.TELEGRAM_WEBHOOK_SECRET!), logger);
    } else if (env.RUN_WORKER_IN_PROCESS) {
      // Long polling runs in exactly one process: here in single-process mode, otherwise in the worker.
      startPolling(bot, logger);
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
