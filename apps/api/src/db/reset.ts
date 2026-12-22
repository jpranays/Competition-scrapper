import { sql } from 'drizzle-orm';
import { runDbScript } from './cli';

/** Drop all app tables (development only). Run `npm run db:migrate && npm run db:seed` afterwards. */
await runDbScript(async ({ db }, env) => {
  if (env.NODE_ENV === 'production') throw new Error('Refusing to reset a production database');
  await db.execute(
    sql`drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade; drop schema if exists pgboss cascade;`,
  );
  console.log('✓ database reset');
});
