import assert from 'node:assert/strict';
import { execFileSync, execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// ODK's distributed JS bundles its unpublished @getodk/common dependency.
// Install the actual external runtime dependencies and use the npm tarball unchanged.
const cwd = fileURLToPath(new URL('../../../node_modules/u5-expression/', import.meta.url));
const archive = 'getodk-xpath-1.1.0.tgz';
const target = join(cwd, 'node_modules', '@getodk', 'xpath');
mkdirSync(cwd, { recursive: true });
writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name: 'formproof-u5-expression', private: true }) + '\n');
execSync('npm install --no-save --package-lock=false --ignore-scripts --no-audit --no-fund jsdom@31.2.0 temporal-polyfill@1.0.9',
  { cwd, stdio: 'inherit' });
execSync('npm pack --ignore-scripts --silent @getodk/xpath@1.1.0', { cwd, stdio: 'inherit' });
const integrity = createHash('sha512').update(readFileSync(join(cwd, archive))).digest('base64');
assert.equal(integrity, 'femdY6+auBkWU9itlsqlhFPoCpu2kKuqefTi/iidCcrwNf8Sy7UZAj6adMmdMBGk2hnVuOBa3ldVgzR4qmfdbQ==');
mkdirSync(target, { recursive: true });
execFileSync('tar', ['-xf', archive, '-C', target, '--strip-components=1'], { cwd, stdio: 'inherit' });
