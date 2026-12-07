import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { filesUnder } from './files.mjs';

const source = 'apps/web/src';
const destination = process.argv[2] ?? 'apps/web/dist';
const files = filesUnder(source);
if (!files.includes(`${source}/index.html`)) throw new Error('Web entry point is missing');

for (const path of files) {
  const target = join(destination, path.slice(source.length + 1));
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(path, target);
}
console.log(`Web build: ${files.length} asset(s)`);
