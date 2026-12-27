import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { zstdCompressSync } from 'node:zlib';
import * as pack from '../../scripts/pack-sessions.mjs';

const { readRollouts, redact, summarize } = pack;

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

test('redacts Basic credentials with zero, one or two padding characters', () => {
  for (const userInfo of ['user:pass', 'user:pw', 'u:pw', 'u:p']) {
    const encoded = Buffer.from(userInfo).toString('base64');
    for (const credential of new Set([encoded, encoded.replace(/=+$/, '')])) {
      for (const prefix of ['Authorization: Basic ', 'bAsIc\t', 'Basic\r\n ']) {
        assert.equal(redact(prefix + credential), prefix + '[REDACTED_TOKEN]');
      }
    }
  }
});

test('redacts authorization header values and standalone bearer tokens', () => {
  const marker = '[REDACTED_TOKEN]';
  const headers = [
    ['AUTHORIZATION:\tBearer ', 'ABC.def_123-~+/==', '\r\nX-Trace: keep'],
    ['"authorization": "Bearer ', 'short', '", "status": 200'],
    ['"authorization":\n "', 'opaque_credential_123456', '", "status": 200'],
    ["'proxy-authorization'\r\n=\r\n\t'Basic ", 'opaque_demo', "'"],
    ["'Authorization' = '", 'opaque_demo', "'"],
    ['Authorization: ', 'Digest username="sample-user", response="sample-response"', '\nAccept: text/plain'],
    ['Proxy-Authorization: ', 'Demo fixture-credential', ''],
    ["curl -H 'Authorization: Basic ", 'dTpw', "' https://fixture.test"],
    ['Bearer ', 'abc~+/', '; next step'],
    ['Bearer ', 'ghp_' + 'a1'.repeat(19) + '.suffix', ''],
    ['Bearer ', 'fixture=opaque==', ''],
    ['Bearer\r\n ', 'wrapped-demo-token', ''],
  ];
  for (const [prefix, credential, suffix] of headers) {
    assert.equal(redact(prefix + credential + suffix), prefix + marker + suffix);
  }
});

test('redacts URL user and password while preserving scheme, host and path', () => {
  const marker = '[REDACTED_TOKEN]';
  for (const [scheme, userInfo] of [
    ['https', 'sample:secret'],
    ['postgresql', 'demo%40user:p%40ss%2Fword'],
    ['git+ssh', 'sample:secret'],
    ['ftp', ':secret'],
    ['https', "demo:pa'ssword"],
    ['https', "de'mo!$&()+,;=:pa:ss%20word"],
    ['https', "de'mo"],
  ]) {
    const suffix = '@localhost:8080/path?q=keep#section';
    assert.equal(redact(scheme + '://' + userInfo + suffix), scheme + '://' + marker + suffix);
  }
  const plainUrl = new URL('https://localhost:8080/path/sample:secret@example');
  assert.equal(redact(plainUrl.href), plainUrl.href);
});

test('rejects unaudited secrets in ZIP members without publishing or printing them', () => {
  const output = mkdtempSync(join(tmpdir(), 'formproof-pack-audit-'));
  const before = readdirSync(output);
  const credential = 'fixture_opaque_auth';
  const userInfo = "de'mo:pa'ssword";
  const token = ['d2XK7aQf', 'M9Up3NcW', '5VgT8eBp', 'Y4j6ZsHr'].join('/');
  try {
    assert.throws(() => pack.writePack(output, new Map([
      ['PACK-README.txt', 'Evidence'],
      ['first.json', JSON.stringify({ authorization: credential }, null, 2)],
      ['sessions.csv', 'text\r\nhttps://' + userInfo + '@localhost\r\n'],
      ['last.jsonl', JSON.stringify({ text: `opaque ${token}` }) + '\n'],
    ])), (error) => {
      assert.match(error.message, /first\.json.*authorization/i);
      assert.match(error.message, /sessions\.csv.*URL user-info/i);
      assert.match(error.message, /last\.jsonl.*high-entropy token/i);
      assert.ok(!error.message.includes(credential));
      assert.ok(!error.message.includes(userInfo));
      assert.ok(!error.message.includes(token));
      return true;
    });
    assert.deepEqual(readdirSync(output), before);
  } finally {
    rmSync(output, { recursive: true });
  }
});

test('publishes the audited ZIP when members contain only redaction markers and metadata', () => {
  const output = mkdtempSync(join(tmpdir(), 'formproof-pack-audit-'));
  try {
    const header = redact('Authorization: Bearer fixture');
    const members = new Map([
      ['PACK-README.txt', 'https://github.com/iCaran/FormProof/blob/48207b95991693f39df643bdbc1f6b2fadf210c3/evidence/receipts/A1.json'],
      ['session.json', JSON.stringify({ text: header })],
      ['sessions.csv', `text\r\n"${header}"\r\n`],
    ]);
    pack.writePack(output, members);
    assert.ok(statSync(join(output, 'FormProof-final-evidence-pack.zip')).isFile());
    assert.equal(readFileSync(join(output, 'PACK-README.txt'), 'utf8'), members.get('PACK-README.txt'));
  } finally {
    rmSync(output, { recursive: true });
  }
});
