import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { build, transform } from 'esbuild';
import { filesUnder } from './files.mjs';
import { report } from '../bench/report.mjs';

const source = 'apps/web/src';
const destination = process.argv[2] ?? 'apps/web/dist';
const files = filesUnder(source).filter((path) => !path.endsWith('.ts'));
if (!files.includes(`${source}/index.html`)) throw new Error('Web entry point is missing');

for (const path of files) {
  const target = join(destination, path.slice(source.length + 1));
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(path, target);
}
const stylesheet = join(destination, 'style.css');
const css = await transform(readFileSync(stylesheet, 'utf8'), { loader: 'css', minify: true, target: 'es2022' });
writeFileSync(stylesheet, css.code);
await build({ entryPoints: [`${source}/main.ts`, `${source}/analysis.worker.ts`], outdir: destination,
  bundle: true, format: 'esm', minify: true, target: 'es2022' });
const compactHtml = html => html.replace(/>\s+</gu, '><');
const revision = process.env.GITHUB_SHA;
const entry = join(destination, 'index.html');
const html = readFileSync(entry, 'utf8');
const index = /^[0-9a-f]{40}$/.test(revision ?? '')
  ? html.replace('</head>', `  <meta name="formproof-revision" content="${revision}">\n</head>`)
  : html;
writeFileSync(entry, compactHtml(index));
const rescored = JSON.parse(readFileSync('bench/results/after-parser-fix.json', 'utf8'));
writeFileSync(join(destination, 'study.html'), compactHtml(report(undefined, rescored)));
console.log(`Web build: ${files.length + 3} asset(s)`);
