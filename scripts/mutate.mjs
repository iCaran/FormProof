import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { mutationCachePath } from '../stryker.config.mjs';
import { root } from './files.mjs';

if (process.argv.length !== 3 || !['core', 'packages/core'].includes(process.argv[2])) {
  throw new Error('Usage: npm run mutate -- core');
}

const report = 'evidence/receipts/mutation/core.json';
const path = join(root, report);
const temporary = `${path}.${randomUUID()}.tmp`;
const cache = mutationCachePath();
try {
  const run = spawnSync(process.execPath, ['node_modules/@stryker-mutator/core/bin/stryker.js', 'run', 'stryker.config.mjs'], {
    cwd: root,
    env: { ...process.env, FORMPROOF_MUTATION_REPORT: temporary,
      NODE_COMPILE_CACHE: join(root, '.stryker-tmp', 'node-cache') },
    stdio: 'inherit',
  });
  if (run.error) throw run.error;
  if (mutationCachePath() !== cache) {
    rmSync(join(root, cache), { force: true });
    throw new Error('Mutation inputs changed during the run');
  }
  const { files } = JSON.parse(readFileSync(temporary, 'utf8'));
  renameSync(temporary, path);
  const mutants = Object.values(files).flatMap((file) => file.mutants);
  if (!mutants.length || mutants.some(({ status }) => ['Pending', 'RuntimeError'].includes(status))) {
    throw new Error(`Stryker did not finish testing the core mutants in ${report}`);
  }
  console.log(`Mutation receipt: ${report}`);
  process.exitCode = run.status ?? 1;
} finally {
  rmSync(temporary, { force: true });
}
