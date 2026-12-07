import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { filesUnder, root } from './files.mjs';

const budgetBytes = 32 * 1024;
const output = mkdtempSync(join(tmpdir(), 'formproof-budget-'));
try {
  execFileSync(process.execPath, ['scripts/build-web.mjs', output], { cwd: root, stdio: 'inherit' });
  const paths = filesUnder('', output);
  if (!paths.includes('index.html')) throw new Error('Bundle is missing the web entry point');
  const bytes = paths.reduce((total, path) => total +
    gzipSync(readFileSync(join(output, path)), { level: 9 }).byteLength, 0);
  console.log(`Bundle budget: ${bytes} / ${budgetBytes} gzip bytes across ${paths.length} asset(s)`);
  if (bytes > budgetBytes) process.exitCode = 1;
} finally {
  rmSync(output, { recursive: true, force: true });
}
