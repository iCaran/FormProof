import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { root } from '../../scripts/files.mjs';

function node(args) {
  const result = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout: 8000 });
  if (result.error) throw result.error;
  return result;
}

test('CLI help returns the reviewed usage text', () => {
  const result = node(['apps/cli/src/cli.mjs', '--help']);
  assert.ok(!result.status, result.stderr);
  assert.equal(result.stdout, readFileSync(join(root, 'tests/locked/cli-help.txt'), 'utf8'));
});

test('CLI rejects an unsupported command', () => {
  const result = node(['apps/cli/src/cli.mjs', 'verify']);
  assert.ok(result.status > 0);
  assert.equal(result.stderr, readFileSync(join(root, 'tests/locked/cli-help.txt'), 'utf8'));
});

test('web build delivers an offline entry point', () => {
  const output = mkdtempSync(join(tmpdir(), 'formproof-web-test-'));
  try {
    const result = node(['scripts/build-web.mjs', output]);
    assert.ok(!result.status, result.stderr);
    const html = readFileSync(join(output, 'index.html'), 'utf8');
    assert.match(html, /<main>\s*<h1>[^<]+<\/h1>/);
    assert.match(html, /Content-Security-Policy[^>]+default-src 'none'/);
    assert.doesNotMatch(html, /(?:src|href)\s*=\s*["'](?:https?:)?\/\//i);
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
});
