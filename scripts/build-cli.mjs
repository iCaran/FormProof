import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { root } from './files.mjs';

const outfile = process.argv[2] ?? join(root, 'apps/cli/dist/formproof.mjs');
const notices = ['LICENSE', 'apps/cli/SAXES-LICENSE', 'node_modules/xmlchars/LICENSE']
  .map((path) => readFileSync(join(root, path), 'utf8')).join('\n');
await build({
  entryPoints: [join(root, 'apps/cli/src/cli.mjs')], outfile, bundle: true,
  platform: 'node', format: 'esm', target: 'node24', banner: { js: `/*\n${notices}*/` },
});
console.log(`CLI build: ${outfile}`);
