import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { filesUnder, root } from './scripts/files.mjs';
import { mutationThreshold } from './scripts/mutation-threshold.mjs';

// See tests/MUTANTS.md for the measured baseline and its receipt.
const baseline = 1872 / 2122 * 100;
const startedAt = '2026-12-15T00:00:00+05:30';

const execution = {
  mutate: ['packages/core/src/**/*.{ts,mjs}'],
  plugins: ['./scripts/mutation-runner.mjs'],
  testRunner: 'formproof-node',
  testFiles: ['tests/unit/expression.test.mjs', 'tests/unit/model.test.mjs', 'tests/unit/verify.test.mjs',
    'tests/unit/b10.test.mjs', 'tests/unit/scholarship.test.mjs',
    ...['tests/property', 'tests/differential'].flatMap((directory) =>
      filesUnder(directory).filter((file) => file.endsWith('.test.mjs')))],
  coverageAnalysis: 'all',
  timeoutMS: 10_000,
  concurrency: Math.min(8, Math.max(1, availableParallelism() - 1)),
};

const hash = (value) => createHash('sha256').update(value).digest('hex');
export function mutationCachePath() {
  const inputs = [
    'package.json', 'package-lock.json', 'tsconfig.json', 'scripts/offline.mjs', 'scripts/mutation-runner.mjs',
    ...filesUnder('packages'), ...filesUnder('tests').filter((file) =>
      file !== 'tests/MUTANTS.md' && !file.startsWith('tests/e2e/')),
  ];
  const fingerprint = hash(JSON.stringify([process.version, process.platform, process.arch, execution,
    inputs.map((file) => [file, hash(readFileSync(join(root, file)))])]));
  return `.stryker-tmp/core-${fingerprint}.json`;
}

export default {
  ...execution,
  thresholds: { break: mutationThreshold(baseline, startedAt, Date.now()) },
  incremental: process.env.CI !== 'true',
  incrementalFile: mutationCachePath(),
  reporters: ['progress', 'clear-text', 'json'],
  clearTextReporter: { reportMutants: false, reportTests: false },
  jsonReporter: { fileName: process.env.FORMPROOF_MUTATION_REPORT ?? 'evidence/receipts/mutation/core.json' },
  symlinkNodeModules: false,
  cleanTempDir: 'always',
  ignorePatterns: ['/evidence', '/docs', '/.codex', '/.github', '/.githooks', '/.agent', '/apps', '/bench', '/tests/e2e'],
};
