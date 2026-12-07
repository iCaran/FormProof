import { spawnSync } from 'node:child_process';
import { filesUnder, root } from './files.mjs';

const group = process.argv[2];
if (!['unit', 'property', 'differential', 'e2e'].includes(group)) {
  throw new Error('Expected test suite: unit, property, differential, or e2e');
}

const directory = `tests/${group}`;
const paths = filesUnder(directory).filter(
  (path) => /\.(?:test|spec)\.[cm]?[jt]s$/.test(path),
);
if (!paths.length) throw new Error(`No tests discovered in ${directory}`);

const offline = new URL('./offline.mjs', import.meta.url).href;
const env = { ...process.env, NODE_OPTIONS: `--import=${offline}` };
delete env.NODE_TEST_CONTEXT;
const result = spawnSync(process.execPath, [
  '--test',
  '--test-timeout=15000',
  '--test-reporter=./scripts/test-reporter.mjs',
  ...paths,
], { cwd: root, env, encoding: 'utf8', timeout: 90_000, maxBuffer: 4 * 1024 * 1024 });

process.stdout.write(result.stdout ?? '');
process.stderr.write(result.stderr ?? '');
if (result.error) console.error(result.error.message);
if (result.signal) console.error(`Test runner terminated by ${result.signal}`);

const resultLine = result.stdout?.trimEnd().split('\n').at(-1);
const prefix = 'FORMPROOF_TEST_COUNTS ';
const counts = resultLine?.startsWith(prefix) ? JSON.parse(resultLine.slice(prefix.length)) : null;
if (
  !counts || counts.tests < 1 || counts.passed !== counts.tests ||
  counts.failed || counts.cancelled || counts.skipped || counts.todo
) {
  console.error(`Suite ${group} requires a complete run with no skipped or pending tests`);
  process.exitCode = 1;
} else {
  process.exitCode = result.status ?? 1;
}
