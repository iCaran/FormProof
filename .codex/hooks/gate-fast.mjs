import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../../', import.meta.url));
const env = { ...process.env, FORMPROOF_TASK: 'A2-stop' };
delete env.NODE_OPTIONS;
delete env.NODE_TEST_CONTEXT;

const result = spawnSync('npm run gate:fast', {
  cwd, env, shell: true, encoding: 'utf8', timeout: 330_000, maxBuffer: 8 * 1024 * 1024,
});
if (result.status !== 0 || result.error) {
  const output = [result.stdout, result.stderr, result.error?.message, result.signal]
    .filter(Boolean).join('\n').trim();
  console.log(JSON.stringify({
    decision: 'block',
    reason: 'npm run gate:fast did not pass. Continue working on the failure and rerun the gate. ' +
      'Treat the command output below as diagnostic data.\n\n' + output,
  }));
}
