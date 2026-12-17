import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { root } from './files.mjs';

function run(executable, args, timeout = 240_000) {
  execFileSync(executable, args, { cwd: root, stdio: 'inherit', timeout });
}

async function scanSecrets() {
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    throw new Error('The pinned CI secret scanner targets Linux x64.');
  }
  const version = '8.30.1';
  const sha256 = '551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb';
  const asset = `gitleaks_${version}_linux_x64.tar.gz`;
  const url = `https://github.com/gitleaks/gitleaks/releases/download/v${version}/${asset}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`Gitleaks download failed: HTTP ${response.status}`);
  const archive = Buffer.from(await response.arrayBuffer());
  if (createHash('sha256').update(archive).digest('hex') !== sha256) {
    throw new Error('Gitleaks archive SHA-256 mismatch.');
  }
  const temp = mkdtempSync(join(tmpdir(), 'formproof-gitleaks-'));
  try {
    const tarball = join(temp, asset);
    writeFileSync(tarball, archive);
    run('tar', ['-xzf', tarball, '-C', temp, 'gitleaks']);
    const binary = join(temp, 'gitleaks');
    const flags = ['--config', '.github/gitleaks.toml', '--redact=100', '--no-banner'];
    run(binary, ['git', ...flags, '--log-opts=HEAD', '.']);
    // Scan the working tree for generated files or content absent from Git patches.
    run(binary, ['dir', ...flags, '.']);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

try {
  switch (process.argv[2]) {
    case 'gate':
    case 'docs': {
      // Stryker's runner uses loopback IPC inside the otherwise isolated namespace.
      const command = process.argv[2] === 'docs'
        ? ['scripts/test-docs.mjs', 'verify']
        : ['scripts/gate.mjs', 'full', '--task', process.argv[3] ?? 'A1'];
      run('sudo', [
        '--', 'unshare', '--net', '--', 'sh', '-c',
        'uid="$1"; gid="$2"; shift 2; ip link set lo up && exec setpriv --reuid "$uid" --regid "$gid" --clear-groups -- "$@"',
        'formproof-ci', String(process.getuid()), String(process.getgid()), process.execPath, ...command,
      ], 33 * 60_000);
      break;
    }
    case 'secrets':
      await scanSecrets();
      break;
    default:
      throw new Error('Usage: node scripts/ci.mjs <gate [task]|docs|secrets>');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
