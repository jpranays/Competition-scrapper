import path from 'node:path';
import { loadEnv, type Env } from '../config/env';
import { createDb, type DbHandle } from './client';
import { dbConfig } from './config';

/** True when `name` (e.g. "migrate") is the script being run, not merely imported or bundled into another file. */
export function isScript(name: string): boolean {
  return new RegExp(`^${name}\\.(ts|js)$`).test(path.basename(process.argv[1] ?? ''));
}

/** Run a database command: load settings, connect, always disconnect, and exit non-zero on failure. */
export async function runDbScript(task: (handle: DbHandle, env: Env) => Promise<void>): Promise<void> {
  let handle: DbHandle | undefined;
  try {
    const env = loadEnv();
    handle = createDb({ ...dbConfig(env), max: 2 });
    await task(handle, env);
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    await handle?.close();
  }
}
