import { PgBoss } from 'pg-boss';
import type { Logger } from 'pino';
import { connectionOptions, type DbConfig } from '../db/config';

/** Background job names and payloads. */
export interface JobPayloads {
  'process-announcement': { announcementId: string };
  'run-discovery': { trigger: 'schedule' | 'manual'; sourceKeys?: string[] };
  'plan-reminders': Record<string, never>;
  'dispatch-notifications': Record<string, never>;
  'daily-maintenance': Record<string, never>;
  'recompute-matches': { userId?: string; competitionId?: string };
}
export type JobName = keyof JobPayloads;
export const JOB_NAMES: JobName[] = ['process-announcement', 'run-discovery', 'plan-reminders', 'dispatch-notifications', 'daily-maintenance', 'recompute-matches'];

export interface SendOptions {
  startAfterSeconds?: number;
  singletonKey?: string;
}

export type JobHandler<N extends JobName> = (data: JobPayloads[N], meta: { retryCount: number }) => Promise<void>;

export interface JobQueue {
  send<N extends JobName>(name: N, data: JobPayloads[N], opts?: SendOptions): Promise<void>;
  work<N extends JobName>(name: N, handler: JobHandler<N>): Promise<void>;
  schedule(name: JobName, cron: string, tz: string): Promise<void>;
  unschedule(name: JobName): Promise<void>;
  stats(): Promise<{ name: string; queued: number; active: number; failed: number; total: number }[]>;
  start(): Promise<void>;
  stop(): Promise<void>;
}

const RETRY: Partial<Record<JobName, { retryLimit: number; retryDelay: number; expireInSeconds: number }>> = {
  'process-announcement': { retryLimit: 3, retryDelay: 30, expireInSeconds: 300 },
  'run-discovery': { retryLimit: 1, retryDelay: 300, expireInSeconds: 3600 },
  'dispatch-notifications': { retryLimit: 0, retryDelay: 0, expireInSeconds: 300 },
  'plan-reminders': { retryLimit: 1, retryDelay: 60, expireInSeconds: 600 },
  'daily-maintenance': { retryLimit: 2, retryDelay: 600, expireInSeconds: 1800 },
  'recompute-matches': { retryLimit: 2, retryDelay: 30, expireInSeconds: 600 },
};

/** Postgres-backed queue (pg-boss): retries with backoff, cron schedules, dead jobs retained for inspection. */
export class PgBossQueue implements JobQueue {
  private readonly boss: PgBoss;
  private started = false;

  constructor(
    config: DbConfig,
    private readonly logger: Logger,
  ) {
    this.boss = new PgBoss({ ...connectionOptions(config), schema: 'pgboss', max: 4 });
    this.boss.on('error', (err: unknown) => this.logger.error({ err: err instanceof Error ? err.message : String(err) }, 'job queue error'));
  }

  async start() {
    if (this.started) return;
    await this.boss.start();
    for (const name of JOB_NAMES) {
      const r = RETRY[name];
      await this.boss.createQueue(name, r ? { retryLimit: r.retryLimit, retryDelay: r.retryDelay, retryBackoff: true, expireInSeconds: r.expireInSeconds } : {});
    }
    this.started = true;
  }

  async stop() {
    if (!this.started) return;
    await this.boss.stop({ graceful: true, timeout: 20_000 });
    this.started = false;
  }

  async send<N extends JobName>(name: N, data: JobPayloads[N], opts: SendOptions = {}) {
    await this.boss.send(name, data as object, {
      ...(opts.startAfterSeconds ? { startAfter: opts.startAfterSeconds } : {}),
      ...(opts.singletonKey ? { singletonKey: opts.singletonKey } : {}),
    });
  }

  async work<N extends JobName>(name: N, handler: JobHandler<N>) {
    await this.boss.work<JobPayloads[N]>(name, async (jobs) => {
      for (const job of jobs) {
        try {
          await handler(job.data, { retryCount: job.retryCount });
        } catch (err) {
          this.logger.error({ err, job: name, id: job.id, retry: job.retryCount }, 'job failed');
          throw err;
        }
      }
    });
  }

  async schedule(name: JobName, cron: string, tz: string) {
    await this.boss.schedule(name, cron, {}, { tz });
  }

  async unschedule(name: JobName) {
    await this.boss.unschedule(name);
  }

  async stats() {
    const queues = await this.boss.getQueues();
    return queues.map((q) => ({ name: q.name, queued: q.queuedCount, active: q.activeCount, failed: q.failedCount, total: q.totalCount }));
  }
}

/**
 * Runs jobs in-process immediately. Used by tests (deterministic) and by CLI scripts.
 * Errors propagate to the caller only when `throwOnError` is set.
 */
export class InlineQueue implements JobQueue {
  private readonly handlers = new Map<JobName, JobHandler<JobName>>();
  readonly sent: { name: JobName; data: unknown }[] = [];
  readonly scheduled = new Map<JobName, string>();
  constructor(private readonly opts: { autoRun?: boolean; throwOnError?: boolean } = { autoRun: true }) {}
  async start() {}
  async stop() {}
  async send<N extends JobName>(name: N, data: JobPayloads[N]) {
    this.sent.push({ name, data });
    const h = this.handlers.get(name);
    if (h && this.opts.autoRun) {
      try {
        await h(data as never, { retryCount: 0 });
      } catch (err) {
        if (this.opts.throwOnError) throw err;
      }
    }
  }
  async work<N extends JobName>(name: N, handler: JobHandler<N>) {
    this.handlers.set(name, handler as JobHandler<JobName>);
  }
  async schedule(name: JobName, cron: string) {
    this.scheduled.set(name, cron);
  }
  async unschedule(name: JobName) {
    this.scheduled.delete(name);
  }
  async stats() {
    return [];
  }
  async run<N extends JobName>(name: N, data: JobPayloads[N]) {
    const h = this.handlers.get(name);
    if (!h) throw new Error(`No handler for ${name}`);
    await h(data as never, { retryCount: 0 });
  }
}
