import { loadEnv } from '../config/env';
import { createContext } from '../context';
import { InlineQueue } from '../jobs/queue';
import { registerJobHandlers } from '../jobs/handlers';
import { runDiscovery } from '../services/discovery/runner';

/** Run one discovery pass from the command line (processes candidates inline). */
async function main() {
  const env = loadEnv();
  const queue = new InlineQueue({ autoRun: true });
  const ctx = createContext(env, queue);
  await registerJobHandlers(ctx);
  const keys = process.argv.slice(2);
  const summary = await runDiscovery(ctx, 'manual', keys.length ? keys : undefined);
  console.log(JSON.stringify(summary, null, 2));
  await ctx.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
