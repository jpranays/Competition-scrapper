// Quick sanity check of the database the app points at.
// Usage: DATABASE_URL=... node scripts/check-db.mjs
import { createRequire } from 'node:module';
const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const { Client } = require('pg');

const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await c.connect();
const t = await c.query(
  "select table_name from information_schema.tables where table_schema = 'public' order by 1",
);
console.log('tables:', t.rows.map((r) => r.table_name).join(', '));
for (const name of t.rows.map((r) => r.table_name)) {
  const r = await c.query(`select count(*)::int as n from "${name}"`);
  console.log(`  ${name}: ${r.rows[0].n}`);
}
const jobs = await c.query(
  "select count(*)::int as n from information_schema.tables where table_schema = 'pgboss'",
);
console.log('pgboss tables:', jobs.rows[0].n);
await c.end();
