import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { delimiter as pathSeparator, dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { filesUnder, root } from './files.mjs';

export function testableFences(markdown, file) {
  const blocks = [];
  let fence;
  for (const [index, line] of markdown.split(/\r?\n/u).entries()) {
    const delimiter = /^ {0,3}(\x60{3,}|~{3,})(.*)$/u.exec(line);
    if (!fence) {
      if (!delimiter || (delimiter[1][0] === '`' && delimiter[2].includes('`'))) continue;
      const kind = /^sh\s+testable(?:\s+(setup|preview))?$/u.exec(delimiter[2].trim());
      fence = { delimiter: delimiter[1], kind, location: `${file}:${index + 1}`, commands: [] };
    } else if (delimiter && delimiter[1].startsWith(fence.delimiter) && !delimiter[2].trim()) {
      if (fence.kind) {
        if (!fence.commands.length) throw new Error(`${fence.location}: empty testable fence`);
        blocks.push({ phase: fence.kind[1] ?? 'verify', location: fence.location, commands: fence.commands });
      }
      fence = undefined;
    } else if (fence.kind && line.trim()) {
      fence.commands.push(line.trim());
    }
  }
  if (fence?.kind) throw new Error(`${fence.location}: unclosed testable fence`);
  return blocks;
}

export function runCommand(file, args, options) {
  const result = spawnSync(file, args, { cwd: root, stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Command failed (${result.signal ?? result.status}): ${[file, ...args].join(' ')}`);
}

async function checkPreview(commands) {
  const command = commands.length === 1 && /^node (scripts\/[\w-]+\.mjs)$/u.exec(commands[0]);
  if (!command) throw new Error('Expected a single Node script in the preview fence');

  const server = spawn(process.execPath, [command[1]], {
    cwd: root,
    env: { ...process.env, FORMPROOF_PREVIEW_PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const closed = once(server, 'close');
  const lines = createInterface({ input: server.stdout });
  const deadline = setTimeout(() => server.kill(), 30_000);
  try {
    for await (const line of lines) {
      console.log(line);
      const address = /^FormProof preview: (http:\/\/127\.0\.0\.1:\d+\/)$/u.exec(line);
      if (!address) continue;
      clearTimeout(deadline);
      // The offline preview serves the scholarship tutorial; evidence links are checked after deployment.
      runCommand(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', 'tests/smoke/pages.spec.mjs',
        '--grep', 'the scholarship tutorial replays, repairs, and checks a new rule'], {
        env: { ...process.env, PAGES_URL: address[1], PLAYWRIGHT_CHANNEL: process.env.FORMPROOF_BROWSER_CHANNEL ?? 'chrome' },
        timeout: 60_000,
      });
      return;
    }
    throw new Error('Preview exited before printing its address');
  } finally {
    clearTimeout(deadline);
    lines.close();
    server.kill();
    await closed;
  }
}

async function main(phase) {
  if (!['setup', 'verify'].includes(phase)) throw new Error('Usage: node scripts/test-docs.mjs <setup|verify>');
  // The CI namespace can reset PATH. Use the npm paired with the Node running this check.
  process.env.PATH = [dirname(process.execPath), process.env.PATH].filter(Boolean).join(pathSeparator);
  const files = ['README.md', ...filesUnder('docs').filter((path) => path.endsWith('.md'))];
  const blocks = files.flatMap((file) => testableFences(readFileSync(join(root, file), 'utf8'), file))
    .filter((block) => (block.phase === 'setup') === (phase === 'setup'));
  if (!blocks.length) throw new Error(`No testable documentation fences for ${phase}`);
  for (const { phase: kind, location, commands } of blocks) {
    console.log(`\n[${location}] ${commands.join('\n')}`);
    try {
      if (kind === 'preview') await checkPreview(commands);
      else for (const command of commands) runCommand(command, [], { shell: true, timeout: 33 * 60_000 });
    } catch (error) {
      throw new Error(`${location}: ${error.message}`, { cause: error });
    }
  }
  console.log(`PASS docs-as-tests (${phase})`);
}

if (import.meta.main) await main(process.argv[2]);
