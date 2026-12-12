import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';
import { filesUnder } from './files.mjs';

const source = 'apps/web/src';
const destination = process.argv[2] ?? 'apps/web/dist';
const files = filesUnder(source).filter((path) => !path.endsWith('.ts'));
if (!files.includes(`${source}/index.html`)) throw new Error('Web entry point is missing');

for (const path of files) {
  const target = join(destination, path.slice(source.length + 1));
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(path, target);
}
await build({ entryPoints: [`${source}/main.ts`, `${source}/analysis.worker.ts`], outdir: destination,
  bundle: true, format: 'esm', minify: true, target: 'es2022' });
console.log(`Web build: ${files.length + 2} asset(s)`);
