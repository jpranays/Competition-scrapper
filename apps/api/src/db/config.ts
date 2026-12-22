import type { ConnectionOptions } from 'node:tls';
import type { Env } from '../config/env';

/** The one description of "which database, and how to connect". Used by the pool, migrations and the job queue. */
export interface DbConfig {
  url: string;
  ssl?: boolean;
  /** Maximum pooled connections. */
  max?: number;
}

export function dbConfig(env: Pick<Env, 'DATABASE_URL' | 'DATABASE_SSL' | 'DATABASE_POOL_MAX'>): DbConfig {
  return { url: env.DATABASE_URL, ssl: env.DATABASE_SSL, max: env.DATABASE_POOL_MAX };
}

/** Connection settings understood by both node-postgres and pg-boss. */
export function connectionOptions(config: DbConfig): { connectionString: string; ssl?: ConnectionOptions } {
  return {
    connectionString: config.url,
    // Hosted poolers (Supabase) present a certificate from a private CA: encrypted, but not CA-verified.
    ...(config.ssl ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}
