import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { collect } from '../../bench/collect.mjs';

test('collection rejects a response missing the CSV sheets before saving', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'fp-collect-repro-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const stdout = [
    { type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify({}) } },
    { type: 'turn.completed', usage: {} },
  ].map(event => JSON.stringify(event)).join('\n');
  await assert.rejects(collect({ model: 'fixture', effort: 'high', prompt: 'fixture' }, dir, {
    spawnProcess: () => ({ status: 0, stdout }),
    readUsage: async () => null,
  }), /Missing CSV/);
  assert.ok(!existsSync(join(dir, 'response.json')));
});
