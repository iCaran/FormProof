import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connect } from 'node:net';
import { lookup } from 'node:dns/promises';
import { inspect } from '../../scripts/no-cheat.mjs';
import { validateTrailers } from '../../scripts/commit-msg.mjs';

test('rejects runner bypasses, vacuous expectations and hard-coded output', () => {
  const snippets = new Map([
    ['it.skip("sample", () => {});', /selector/],
    ['it?.["on" + "ly"]("sample", () => {});', /selector/],
    ['const key = "skip"; it[key]("sample", () => {});', /selector/],
    ['const { only: focused } = test;', /selector/],
    ['test("sample", { skip: condition }, fn);', /option/],
    ['expect((true));', /observe/],
    ['const answer = { count: 4 }; assert.deepEqual(result, answer);', /Hard-coded/],
    ['import { equal as verify } from "node:assert"; verify(4, result);', /Hard-coded/],
    ['expect(result).toMatchInlineSnapshot();', /Hard-coded/],
  ]);
  for (const [source, diagnostic] of snippets) {
    assert.match(inspect('tests/example.test.ts', source).join('\n'), diagnostic);
  }
});

test('checks determinism, dynamic code and unfinished source', () => {
  const snippets = new Map([
    ['const f = Math.random;', /deterministic/],
    ['globalThis.Date["now"]();', /deterministic/],
    ['const { now: clock } = Date;', /deterministic/],
    ['const execute = eval;', /Dynamic code/],
    ['new globalThis["Func" + "tion"]("return 1");', /Dynamic code/],
    ['// TODO finish this', /TODO/],
    ['import fixture from "../../../tests/locked/example.json";', /imports test/],
  ]);
  for (const [source, diagnostic] of snippets) {
    assert.match(inspect('packages/core/src/example.ts', source).join('\n'), diagnostic);
  }
});

test('ignores strings that describe bad syntax and accepts an oracle assertion', () => {
  const source = 'const sample = "it.skip, expect(true)"; assert.deepEqual(actual, oracle(input));';
  assert.ok(!inspect('tests/example.test.mjs', source).length);
});

test('requires valid, unique trailers in the final trailer block', () => {
  const message = [
    'Set up guardrails', '', 'Task: A1b', 'Stage: Plan', 'Codex-Model: gpt-6.2-sol',
    'Codex-Effort: medium', 'Codex-Surface: app', '',
  ].join('\n');
  assert.ok(!validateTrailers(message).length);
  assert.ok(!validateTrailers(message + 'Codex-Session: session-A1\n').length);
  assert.match(validateTrailers(message + 'Codex-Session: \n').join(' '), /Codex-Session trailer/);
  assert.match(validateTrailers(message + 'Codex-Session: a\nCodex-Session: b\n').join(' '), /Codex-Session trailer/);
  assert.match(validateTrailers(message + 'Codex-Model: Another\n').join(' '), /Codex-Model trailer/);
  for (const required of ['Codex-Model', 'Codex-Effort', 'Codex-Surface']) {
    const incomplete = message.split('\n').filter((line) => !line.startsWith(required + ':')).join('\n');
    assert.ok(validateTrailers(incomplete).some((error) => error.includes(required + ' trailer')));
  }
  assert.match(validateTrailers('Task: A1\nStage: Plan\n\nBody').join(' '), /Task trailer/);
  assert.match(validateTrailers('Set up\n\nTask: A1\nTask: A2\nStage: Plan\n').join(' '), /Task trailer/);
  assert.match(validateTrailers('Set up\n\nTask: A1\nStage: \n').join(' '), /Stage trailer/);
});

test('rejects placeholders and mixed provenance and accepts an all-none human declaration', () => {
  const message = [
    'Change', '', 'Task: A1b', 'Stage: Plan', 'Codex-Model: gpt-6.2-sol',
    'Codex-Effort: medium', 'Codex-Surface: app', '',
  ].join('\n');
  const human = message.replace(/^(Codex-[^:]+): .*$/gm, '$1: none');
  assert.ok(!validateTrailers(human).length);
  assert.match(validateTrailers(message.replace('medium', 'Unknown')).join(' '), /Codex-Effort trailer/);
  assert.match(validateTrailers(message.replace('medium', 'uNkNoWn')).join(' '), /Codex-Effort trailer/);
  assert.match(validateTrailers(message.replace('medium', 'none')).join(' '), /use none for all three/);
});

test('rejects common HTTP, socket, and DNS entry points before I/O', () => {
  const blocked = /Network access is disabled/;
  assert.throws(() => fetch('https://formproof.invalid'), blocked);
  assert.throws(() => connect({ host: '127.0.0.1', port: 1 }), blocked);
  assert.throws(() => lookup('formproof.invalid'), blocked);
});
