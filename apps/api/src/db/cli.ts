import path from 'node:path';
import { loadEnv, type Env } from '../config/env';
import { createDb, type DbHandle } from './client';
import { dbConfig } from './config';

/** True when `name` (e.g. "migrate") is the script being run, not merely imported or bundled into another file. */
export function isScript(name: string): boolean {
  return new RegExp(`^${name}\\.(ts|js)$`).test(path.basename(process.argv[1] ?? ''));
}

/** Plain-language advice for the usual connection problems, or null for anything else. */
export function connectionHint(err: unknown): string | null {
  const cause = err instanceof Error && err.cause instanceof Error ? err.cause : err;
  const message = cause instanceof Error ? cause.message : String(cause);
  if (/ECIRCUITBREAKER|too many authentication failures/i.test(message)) {
    return '✗ The database has paused new connections after repeated wrong passwords. Stop every running copy of the app, wait 2 minutes, then try again.';
  }
  if (/password authentication failed/i.test(message)) return '✗ Wrong database password. Check DATABASE_URL in apps/api/.env.';
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|connection timeout/i.test(message)) return `✗ Could not reach the database (${message}). Check your internet connection and DATABASE_URL.`;
  return null;
}

/** Run a database command: load settings, connect, always disconnect, and exit non-zero on failure. */
export async function runDbScript(task: (handle: DbHandle, env: Env) => Promise<void>): Promise<void> {
  let handle: DbHandle | undefined;
  try {
    const env = loadEnv();
    handle = createDb({ ...dbConfig(env), max: 2 });
    await task(handle, env);
  } catch (err) {
    console.error(connectionHint(err) ?? err);
    process.exitCode = 1;
  } finally {
    await handle?.close();
  }
}
