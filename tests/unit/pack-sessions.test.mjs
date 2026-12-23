import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { zstdCompressSync } from 'node:zlib';
import { readRollouts, redact, summarize } from '../../scripts/pack-sessions.mjs';

test('combines continuation files while preserving prompt text and cumulative snapshots', () => {
  const directory = mkdtempSync(join(tmpdir(), 'formproof-pack-'));
  const id = '019ef47f-704c-7100-8888-111111111111';
  const start = '2026-12-04T19:00:00Z';
  const end = '2026-12-04T19:01:00Z';
  const event = (type, payload, timestamp = start) => ({ type, payload, timestamp });
  const meta = (timestamp) => event('session_meta', { id, timestamp, thread_source: 'user' }, timestamp);
  const usage = (total_tokens) => event('token_usage_record', { thread_id: id, thread_token_usage: { total_tokens } }, end);
  const task = 'E1';
  const prompt = `[stage=Document task=${task}]\n  Check this,\nplease.\n`;
  const chat = event('response_item', { type: 'message', role: 'user',
    content: [{ type: 'input_text', text: prompt }, { type: 'input_text', text: 'Injected rules' }],
    internal_chat_message_metadata_passthrough: { turn_id: 'test-turn', content_item_kinds: ['user.text', 'agents_md.instructions'] } });
  const lines = (...rows) => rows.map((row) => JSON.stringify(row)).join('\n');
  const initial = meta(start), resumed = meta(end), lastUsage = usage(33);
  const files = ['start.jsonl', 'resume.jsonl.zst'];
  try {
    writeFileSync(join(directory, files[0]), lines(initial, chat, usage(20)));
    writeFileSync(join(directory, files[1]), zstdCompressSync(lines(resumed, lastUsage)));
    const sessions = readRollouts(directory);
    const session = summarize(sessions.get(id));
    assert.deepEqual([...sessions.keys()], [initial.payload.id]);
    assert.deepEqual(session.messages[0].parts, [{ text: chat.payload.content[0].text }]);
    assert.deepEqual(session.task_ids, [prompt.match(/\btask=(\w+)/)[1]]);
    assert.equal(session.segment_count, files.length);
    assert.equal(session.date_ist, new Date(Date.parse(start) + 330 * 60_000).toISOString().slice(0, 10));
    assert.equal(session.duration_ms, Date.parse(end) - Date.parse(start));
    assert.equal(session.total_tokens, lastUsage.payload.thread_token_usage.total_tokens);
  } finally {
    rmSync(directory, { recursive: true });
  }
});

test('redacts personal paths, email and credentials while retaining metadata', () => {
  const token = 'ghp_' + 'a1'.repeat(19);
  const input = `user@example.test, ${token}, C:\\Users\\Sample\\FormProof, file:///home/sample/repo, basic verification.`;
  const expected = input.replace('user@example.test', '[REDACTED_EMAIL]').replace(token, '[REDACTED_TOKEN]')
    .replace('C:\\Users\\Sample', '[REDACTED_HOME]').replace('file:///home/sample', '[REDACTED_HOME]');
  assert.equal(redact(input), expected);
});
