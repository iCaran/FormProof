import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

// Read the same account windows as /status. Never persist the full account response.
export async function usage(cwd, { spawnProcess = spawn } = {}) {
  const child = spawnProcess('codex', ['app-server', '--disable', 'plugins', '--disable', 'apps'],
    { cwd, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  const timer = setTimeout(() => child.kill(), 15000);
  child.stdin.on('error', () => {});
  const send = (message) => child.stdin.write(JSON.stringify(message) + '\n');
  try {
    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'formproof', version: '1' } } });
    for await (const line of createInterface({ input: child.stdout })) {
      const { id, result, error } = JSON.parse(line);
      if (error) break;
      if (id === 1) {
        send({ method: 'initialized' });
        send({ id: 2, method: 'account/rateLimits/read', params: { excludeResetCreditDetails: true } });
      }
      if (id === 2) {
        const { primary, secondary } = result.rateLimits;
        return [primary, secondary].filter(Boolean).map(({ usedPercent, windowDurationMins, resetsAt }) =>
          ({ usedPercent, windowDurationMins, resetsAt }));
      }
    }
    return null;
  } finally { clearTimeout(timer); child.kill(); }
}
