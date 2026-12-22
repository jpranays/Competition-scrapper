import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { connectionOptions, type DbConfig } from './config';
import * as schema from './schema';

export type Db = NodePgDatabase<typeof schema>;
/** A database handle or an open transaction — services accept either. */
export type DbOrTx = Db | Parameters<Parameters<Db['transaction']>[0]>[0];

// Return DATE columns as plain 'YYYY-MM-DD' strings (never shift through JS Date/timezones).
pg.types.setTypeParser(1082, (v) => v);

export interface DbHandle {
  db: Db;
  pool: pg.Pool;
  close: () => Promise<void>;
}

export type ConnectionLostHandler = (err: Error) => void;

const logLostConnection: ConnectionLostHandler = (err) => console.warn(`Database connection lost: ${err.message}`);

export function createDb(config: DbConfig, onConnectionLost: ConnectionLostHandler = logLostConnection): DbHandle {
  const pool = new pg.Pool({
    ...connectionOptions(config),
    max: config.max ?? 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
    keepAlive: true,
  });
  // Connections drop in normal operation (laptop sleep, network change, pooler restart). Without these
  // listeners Node treats the drop as an uncaught error and exits; with them the pool discards the
  // dead connection and opens a new one for the next query.
  pool.on('error', onConnectionLost);
  pool.on('connect', (client) => {
    // Covers a connection lost while checked out, between two queries of a transaction. The next query rejects.
    client.on('error', () => undefined);
  });
  return { db: drizzle(pool, { schema }), pool, close: () => pool.end() };
}

export { schema };
