import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';
import { PassThrough, Writable } from 'node:stream';
import test from 'node:test';
import { collect, promptFor } from '../../bench/collect.mjs';
import { usage } from '../../bench/usage.mjs';
import { root } from '../../scripts/files.mjs';

const policy = '1. Ask age.\n2. Show the permit when age is at least 18.';
const contract = 'Return survey.csv, choices.csv and settings.csv as strings.';
const hidden = ['when age >= 18 then permit must be visible'];
const prompt = promptFor(policy, contract, hidden);
const protocol = JSON.parse(readFileSync(new URL('../fixtures/collect-protocol.json', import.meta.url), 'utf8'));
const raw = JSON.stringify({
  'survey.csv': 'type,name,label,relevant,required,constraint\ninteger,age,Age,,yes,',
  'choices.csv': 'list_name,name,label',
  'settings.csv': 'form_title,form_id\nExample,example',
});
const message = text => ({ type: 'item.completed', item: { type: 'agent_message', text } });
const completed = { type: 'turn.completed', usage: { input_tokens: 20, cached_input_tokens: 3, output_tokens: 10 } };
const output = (...events) => events.map(event => JSON.stringify(event)).join('\n');

function directory(t) {
  const dir = mkdtempSync(join(tmpdir(), 'fp-collect-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// Every collection test supplies both adapters, so no Codex process can start.
function offlineCollect(dir, spawnProcess, readUsage = async () => null) {
  return collect({ model: 'test-model', effort: 'high', prompt }, dir, { spawnProcess, readUsage });
}

test('collection sends only the public policy and contract to an isolated generator', async t => {
  const dir = directory(t);
  const usageCalls = [];
  const snapshots = [];
  let calls = 0;
  const record = await offlineCollect(dir, (command, args, options) => {
    calls++;
    assert.equal(command, protocol.executable);
    assert.equal(options.input, prompt);
    assert.equal(prompt, [policy, contract].join('\n'));
    assert.ok(!options.input.includes(hidden[0]));
    const rel = relative(root, options.cwd);
    assert.ok(isAbsolute(rel) || /^\.\.([\\/]|$)/u.test(rel));
    assert.notEqual(options.cwd, dir);
    for (const flag of ['--ignore-user-config', '--ephemeral', '--no-read-memories', '--no-subagents']) {
      assert.ok(args.includes(flag), flag);
    }
    for (const feature of ['shell_tool', 'unified_exec', 'plugins', 'apps', 'hooks', 'browser_use', 'computer_use']) {
      assert.ok(args.some((arg, i) => arg === '--disable' && args[i + 1] === feature), feature);
    }
    assert.equal(args[args.indexOf('--web-search') + 1], protocol.webSearch);
    assert.equal(args[args.indexOf('--sandbox') + 1], protocol.sandbox);
    const schema = JSON.parse(readFileSync(args[args.indexOf('--output-schema') + 1], 'utf8'));
    assert.deepEqual(schema.required, protocol.sheets);
    assert.ok(schema.additionalProperties === false);
    return { status: 0, stdout: output(message(raw), completed) };
  }, async cwd => {
    usageCalls.push(cwd);
    const snapshot = [{ usedPercent: usageCalls.length }];
    snapshots.push(snapshot);
    return snapshot;
  });
  assert.equal(calls, usageCalls.length / 2);
  assert.deepEqual(record.before, snapshots.at(0));
  assert.deepEqual(record.after, snapshots.at(-1));
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'response.json'), 'utf8')), record);
  assert.throws(() => promptFor(policy, 'Read rules.txt', hidden), /Hidden rule/);
  assert.throws(() => promptFor(policy, hidden[0].toUpperCase(), hidden), /Hidden rule/);
});

test('collection rejects generator tool calls before saving a draft', async t => {
  const dir = directory(t);
  const tool = { type: 'item.completed', item: { type: 'command_execution', command: 'read rules.txt' } };
  await assert.rejects(offlineCollect(dir, () => ({ status: 0, stdout: output(tool, message(raw), completed) })),
    /Unexpected generator tool use/);
  assert.ok(!existsSync(join(dir, 'response.json')));
});

test('collection rejects failed processes even if they emitted a valid draft', async t => {
  const dir = directory(t);
  await assert.rejects(offlineCollect(dir, () => ({ status: 1, stdout: output(message(raw), completed) })), /Codex failed/);
  assert.ok(!existsSync(join(dir, 'response.json')));
  const failure = Error('process failed to start');
  await assert.rejects(offlineCollect(dir, () => ({ error: failure })), error => error === failure);
  assert.ok(!existsSync(join(dir, 'response.json')));
});

test('collection rejects malformed event streams and missing outputs', async t => {
  const dir = directory(t);
  for (const stdout of ['not JSON', output(completed), output(message(''), completed),
    output(message('x'.repeat(100001)), completed)]) {
    await assert.rejects(offlineCollect(dir, () => ({ status: 0, stdout })));
    assert.ok(!existsSync(join(dir, 'response.json')));
  }
});

test('collection rejects malformed CSV responses before saving a draft', async t => {
  const dir = directory(t);
  for (const invalid of ['{bad JSON', '{}', JSON.stringify({ 'survey.csv': 42 })]) {
    await assert.rejects(offlineCollect(dir, () => ({ status: 0, stdout: output(message(invalid), completed) })));
    assert.ok(!existsSync(join(dir, 'response.json')));
  }
});

function accountProcess(reply) {
  const messages = [];
  const stdout = new PassThrough();
  const child = {
    stdout, killed: false,
    stdin: new Writable({
      write(chunk, _encoding, done) {
        const message = JSON.parse(chunk.toString());
        messages.push(message);
        if (message.id === 1) stdout.write(JSON.stringify({ id: 1, result: {} }) + '\n');
        if (message.id === 2) stdout.end(JSON.stringify(reply) + '\n');
        done();
      },
    }),
    kill() { this.killed = true; stdout.end(); },
  };
  return { child, messages };
}

test('usage requests account windows and retains only the numeric fields', async () => {
  const reply = { id: 2, result: { rateLimits: {
    primary: { usedPercent: 12, windowDurationMins: 300, resetsAt: 100, secret: 'private' },
    secondary: { usedPercent: 4, windowDurationMins: 10080, resetsAt: 200, secret: 'private' },
    accountId: 'private',
  } } };
  const { child, messages } = accountProcess(reply);
  const cwd = join(root, 'isolated');
  const result = await usage(cwd, { spawnProcess: (command, args, options) => {
    assert.equal(command, protocol.executable);
    assert.equal(args[0], protocol.accountCommand);
    assert.equal(options.cwd, cwd);
    return child;
  } });
  assert.deepEqual(messages.map(message => message.method), protocol.rpcMethods);
  assert.ok(messages[2].params.excludeResetCreditDetails);
  const windows = reply.result.rateLimits;
  const expected = [windows.primary, windows.secondary].map(({ usedPercent, windowDurationMins, resetsAt }) =>
    ({ usedPercent, windowDurationMins, resetsAt }));
  assert.deepEqual(result, expected);
  assert.ok(child.killed);
});

test('usage returns no account data on an RPC error and closes the process', async () => {
  const { child } = accountProcess({ id: 2, error: { message: 'private error' } });
  assert.ok((await usage('isolated', { spawnProcess: () => child })) === null);
  assert.ok(child.killed);
});
