import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { loadEnv } from '../config/env';
import { createDb } from './client';

const here = path.dirname(fileURLToPath(import.meta.url));
/** Works from src/db (tsx) and from dist/ (bundled build copies drizzle/ next to it). */
export const MIGRATIONS_DIR =
  [path.resolve(here, '../../drizzle'), path.resolve(here, './drizzle'), path.resolve(here, '../drizzle')].find((p) =>
    fs.existsSync(path.join(p, 'meta', '_journal.json')),
  ) ?? path.resolve(here, '../../drizzle');

export async function runMigrations(databaseUrl: string, ssl = false, folder = MIGRATIONS_DIR) {
  const handle = createDb(databaseUrl, { ssl, max: 1 });
  try {
    await migrate(handle.db, { migrationsFolder: folder });
  } finally {
    await handle.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const env = loadEnv();
  runMigrations(env.DATABASE_URL, env.DATABASE_SSL)
    .then(() => {
      console.log('✓ migrations applied');
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
