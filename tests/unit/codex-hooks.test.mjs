import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const config = JSON.parse(readFileSync(join(root, '.codex/hooks.json'), 'utf8')).hooks;

function runHook(script, cwd, input) {
  const result = spawnSync(process.execPath, [join(cwd, '.codex/hooks', script)], {
    cwd, input: JSON.stringify(input), encoding: 'utf8', timeout: 10_000,
  });
  assert.ifError(result.error);
  assert.ok(result.status === 0, result.stderr);
  return result.stdout ? JSON.parse(result.stdout) : undefined;
}

test('PreToolUse denies patches to locked files, including move destinations', () => {
  const tool = 'apply_patch';
  assert.ok(new RegExp(config.PreToolUse[0].matcher).test(tool));
  const check = (header, cwd = root) => runHook('protect-locked.mjs', root, {
    cwd, tool_name: tool,
    tool_input: { command: `*** Begin Patch\n${header}\n*** End Patch\n` },
  });
  for (const [header, cwd] of [
    ['*** Add File: tests/locked/probe.txt', root],
    ['*** Delete File: ../locked/probe.txt', join(root, 'tests/unit')],
    [`*** Update File: ${join(root, 'tests/locked/probe.txt')}`, root],
    ['*** Update File: tests/unit/probe.txt\n*** Move to: tests/locked/probe.txt', root],
  ]) {
    const decision = check(header, cwd).hookSpecificOutput;
    assert.match(decision.hookEventName, /^PreToolUse$/);
    assert.match(decision.permissionDecision, /^deny$/);
    assert.match(decision.permissionDecisionReason, /tests\/locked/);
  }
  assert.ok(!check('*** Add File: tests/unit/probe.txt'));
  assert.ok(!check('*** Add File: tests/locked-samples/probe.txt'));
});

test('PreToolUse denies shell commands with literal locked paths', () => {
  const tool = 'Bash';
  assert.ok(new RegExp(config.PreToolUse[0].matcher).test(tool));
  const check = (command, workdir) => runHook('protect-locked.mjs', root, {
    cwd: root, tool_name: tool, tool_input: { command, workdir },
  });
  assert.match(
    check('Set-Content ".\\Tests\\.\\Locked\\probe.txt" probe').hookSpecificOutput.permissionDecision,
    /^deny$/,
  );
  assert.match(
    check('touch locked/probe.txt', 'tests').hookSpecificOutput.permissionDecision, /^deny$/,
  );
  assert.ok(!check('git status --short'));
});

test('Stop requests another pass with the failing test output, then permits a clean stop', (t) => {
  const fixture = mkdtempSync(join(tmpdir(), 'formproof-stop-'));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  const hook = join(fixture, '.codex/hooks/gate-fast.mjs');
  mkdirSync(dirname(hook), { recursive: true });
  copyFileSync(join(root, '.codex/hooks/gate-fast.mjs'), hook);
  writeFileSync(join(fixture, 'package.json'), JSON.stringify({
    scripts: { 'gate:fast': 'node --test probe.test.mjs' },
  }));
  const probe = join(fixture, 'probe.test.mjs');
  const seed = 'import { test } from "node:test";\ntest("stop gate probe", () => { BODY });\n';
  const stop = (active) => runHook('gate-fast.mjs', fixture, {
    cwd: fixture, hook_event_name: 'Stop', stop_hook_active: active,
  });
  assert.ok(config.Stop[0].hooks.some(({ command }) => command.endsWith('/gate-fast.mjs"')));
  writeFileSync(probe, seed.replace('BODY', 'throw new Error("seeded unit failure");'));
  const first = stop(false);
  assert.match(first.decision, /^block$/);
  assert.match(first.reason, /seeded unit failure/);
  assert.match(stop(true).decision, /^block$/);
  writeFileSync(probe, seed.replace('BODY', ''));
  assert.ok(!stop(true));
});
