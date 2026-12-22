import { loadEnv } from './config/env';
import { createContext } from './context';
import { PgBossQueue } from './jobs/queue';
import { registerJobHandlers, scheduleRecurringJobs } from './jobs/handlers';
import { createLogger } from './lib/logger';
import { runMigrations } from './db/migrate';
import { BOT_COMMANDS, createBot } from './telegram/bot';

/**
 * Dedicated worker process (use when RUN_WORKER_IN_PROCESS=false on the web service).
 * Runs discovery, extraction, reminders, notification delivery and Telegram long polling.
 */
async function main() {
  const env = loadEnv();
  const logger = createLogger(env.LOG_LEVEL, env.NODE_ENV === 'development');
  await runMigrations(env.DATABASE_URL, env.DATABASE_SSL);
  const queue = new PgBossQueue(env.DATABASE_URL, logger, env.DATABASE_SSL);
  const ctx = createContext(env, queue, { logger });
  await queue.start();
  await registerJobHandlers(ctx);
  await scheduleRecurringJobs(ctx);
  logger.info('worker started');

  const bot = env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_MODE === 'polling' ? createBot(ctx, env.TELEGRAM_BOT_TOKEN) : null;
  if (bot) {
    await bot.api.setMyCommands(BOT_COMMANDS).catch(() => undefined);
    void bot.start({ allowed_updates: ['message', 'callback_query', 'channel_post'], onStart: (me) => logger.info(`telegram bot @${me.username} polling`) });
  }

  const shutdown = async () => {
    await bot?.stop().catch(() => undefined);
    await ctx.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
