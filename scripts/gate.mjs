import { spawnSync } from 'node:child_process';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { root } from './files.mjs';

const [mode, flag, taskValue, ...extras] = process.argv.slice(2);
const task = taskValue ?? process.env.FORMPROOF_TASK ?? 'A1';
if (
  !['fast', 'full'].includes(mode) || extras.length ||
  (flag !== undefined && (flag !== '--task' || taskValue === undefined)) ||
  !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(task) ||
  /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(task)
) {
  console.error('Usage: npm run gate[:fast] -- --task <task-id>');
  process.exit(2);
}

function git(...args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', timeout: 10_000 });
  if (result.status !== 0) throw new Error(result.error?.message ?? result.stderr.trim());
  return result.stdout.trim();
}

const steps = [
  { name: 'lint', args: ['scripts/no-cheat.mjs'] },
  { name: 'typecheck', args: ['node_modules/typescript/bin/tsc', '--project', 'tsconfig.json'] },
  { name: 'unit', args: ['scripts/test.mjs', 'unit'], tests: true },
];
if (mode === 'full') {
  steps.push(
    { name: 'property', args: ['scripts/test.mjs', 'property'], tests: true },
    { name: 'differential', args: ['scripts/test.mjs', 'differential'], tests: true },
    { name: 'e2e', args: ['scripts/test.mjs', 'e2e'], tests: true, artifact: 'evidence/receipts/browser/' },
    { name: 'bundle-budget', args: ['scripts/bundle-budget.mjs'] },
    { name: 'mutation', args: ['scripts/mutate.mjs', 'core'], timeout: 30 * 60_000,
      artifact: 'evidence/receipts/mutation/core.json' },
  );
}

const env = { ...process.env };
delete env.NODE_OPTIONS;
delete env.NODE_TEST_CONTEXT;

const receipt = {
  schemaVersion: 1,
  task,
  mode,
  gitSha: git('rev-parse', 'HEAD'),
  dirty: Boolean(git('status', '--porcelain=v1', '--untracked-files=normal')),
  nodeVersion: process.version,
  startedAt: new Date().toISOString(),
  commands: [],
};

function testCounts(stdout) {
  const prefix = 'FORMPROOF_TEST_COUNTS ';
  const last = stdout.trimEnd().split('\n').at(-1);
  if (!last?.startsWith(prefix)) return null;
  try {
    const counts = JSON.parse(last.slice(prefix.length));
    const keys = ['tests', 'passed', 'failed', 'cancelled', 'skipped', 'todo'];
    if (!keys.every((key) => Number.isSafeInteger(counts[key]) && counts[key] >= 0)) return null;
    return Object.fromEntries(keys.map((key) => [key, counts[key]]));
  } catch {
    return null;
  }
}

const started = performance.now();
for (const step of steps) {
  const command = ['node', ...step.args];
  console.log(`\n[${step.name}] ${command.join(' ')}`);
  const stepStart = performance.now();
  const run = spawnSync(process.execPath, step.args, {
    cwd: root,
    env,
    encoding: 'utf8',
    timeout: step.timeout ?? 100_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  const durationMs = Math.round(performance.now() - stepStart);
  process.stdout.write(run.stdout ?? '');
  process.stderr.write(run.stderr ?? '');
  if (run.error) console.error(run.error.message);
  if (run.signal) console.error(`Process terminated by ${run.signal}`);
  const counts = step.tests ? testCounts(run.stdout ?? '') : null;
  const passed = run.status === 0 && (!step.tests || (
    counts?.tests > 0 && counts.passed === counts.tests &&
    !(counts.failed || counts.cancelled || counts.skipped || counts.todo)
  ));
  receipt.commands.push({
    name: step.name,
    command,
    exitCode: run.status,
    durationMs,
    signal: run.signal,
    error: run.error?.message ?? null,
    testCounts: counts,
    ...(step.artifact && { artifact: step.artifact }),
    passed,
  });
}

receipt.passed = receipt.commands.every((step) => step.passed);
receipt.durationMs = Math.round(performance.now() - started);
receipt.finishedAt = new Date().toISOString();
const directory = join(root, 'evidence', 'receipts');
const output = join(directory, `${task}.json`);
const temp = join(directory, `.${task}.${randomUUID()}.tmp`);
mkdirSync(directory, { recursive: true });
try {
  writeFileSync(temp, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
  renameSync(temp, output);
} finally {
  rmSync(temp, { force: true });
}
console.log(`\n${receipt.passed ? 'PASS' : 'FAIL'} evidence/receipts/${task}.json`);
process.exitCode = receipt.passed ? 0 : 1;
