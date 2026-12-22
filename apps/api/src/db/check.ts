import { sql } from 'drizzle-orm';
import { runDbScript } from './cli';

/** `npm run db:check` — read-only: shows which database is in use and how many rows each table holds. */
await runDbScript(async ({ db }, env) => {
  const { hostname, pathname } = new URL(env.DATABASE_URL);
  const { rows } = await db.execute<{ name: string }>(
    sql`select table_name as name from information_schema.tables where table_schema = 'public' order by 1`,
  );
  console.log(`✓ connected to ${hostname}${pathname}`);
  if (!rows.length) console.log('No tables yet. Run: npm run db:seed');
  for (const { name } of rows) {
    const count = await db.execute<{ n: number }>(sql`select count(*)::int as n from ${sql.identifier(name)}`);
    console.log(`  ${name}: ${count.rows[0]!.n}`);
  }
});
