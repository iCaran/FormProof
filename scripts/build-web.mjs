import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { filesUnder, root } from './files.mjs';

const source = 'apps/web/src';
const destination = process.argv[2] ?? 'apps/web/dist';
const entry = `${source}/index.html`;
const paths = [...filesUnder(source), ...filesUnder('packages/core/src')].filter((path) => path !== entry);

function copy(sourcePath, targetPath) {
  const target = join(destination, targetPath);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(sourcePath, target);
}

const require = createRequire(new URL('../apps/web/package.json', import.meta.url));
const preact = dirname(require.resolve('preact/package.json'));
for (const path of paths) copy(join(root, path), path);
copy(join(preact, 'dist/preact.mjs'), `${source}/preact.mjs`);
copy(join(preact, 'LICENSE'), `${source}/preact.LICENSE`);

const revision = process.env.GITHUB_SHA;
const html = readFileSync(join(root, entry), 'utf8');
const page = /^[0-9a-f]{40}$/.test(revision ?? '')
  ? html.replace('</head>', `  <meta name="formproof-revision" content="${revision}">\n</head>`)
  : html;
writeFileSync(join(destination, 'index.html'), page);
console.log(`Web build: ${paths.length + 3} asset(s)`);
