import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { isScript, runDbScript } from './cli';
import { createDb } from './client';
import { dbConfig, type DbConfig } from './config';

const here = path.dirname(fileURLToPath(import.meta.url));
/** Works from src/db (tsx) and from dist/ (bundled build copies drizzle/ next to it). */
export const MIGRATIONS_DIR =
  [path.resolve(here, '../../drizzle'), path.resolve(here, './drizzle'), path.resolve(here, '../drizzle')].find((p) =>
    fs.existsSync(path.join(p, 'meta', '_journal.json')),
  ) ?? path.resolve(here, '../../drizzle');

/** Apply pending migrations over a short-lived connection. */
export async function runMigrations(config: DbConfig, folder = MIGRATIONS_DIR) {
  const handle = createDb({ ...config, max: 1 });
  try {
    await migrate(handle.db, { migrationsFolder: folder });
  } finally {
    await handle.close();
  }
}

if (isScript('migrate')) {
  await runDbScript(async (_handle, env) => {
    await runMigrations(dbConfig(env));
    console.log('✓ migrations applied');
  });
}
