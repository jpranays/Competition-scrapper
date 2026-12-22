import { sql } from 'drizzle-orm';
import { loadEnv } from '../config/env';
import { createDb } from './client';

/** Drop all app tables (development only). Run `npm run db:migrate && npm run db:seed` afterwards. */
const env = loadEnv();
if (env.NODE_ENV === 'production') {
  console.error('Refusing to reset a production database');
  process.exit(1);
}
const handle = createDb(env.DATABASE_URL, { ssl: env.DATABASE_SSL, max: 1 });
handle.db
  .execute(sql`drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade; drop schema if exists pgboss cascade;`)
  .then(() => console.log('✓ database reset'))
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => handle.close());
