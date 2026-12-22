// Production build: bundle the API (including the workspace @surtaal/shared package)
// into dist/, leaving npm dependencies external, and copy SQL migrations alongside.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const external = Object.keys(pkg.dependencies).filter((d) => d !== '@surtaal/shared');

fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });
await build({
  absWorkingDir: root,
  entryPoints: { server: 'src/server.ts', worker: 'src/worker.ts', migrate: 'src/db/migrate.ts', seed: 'src/db/seed.ts' },
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  external,
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
});
fs.cpSync(path.join(root, 'drizzle'), path.join(root, 'dist', 'drizzle'), { recursive: true });
console.log('✓ API built to apps/api/dist');
