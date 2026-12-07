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
  assert.ok(!validateTrailers('Set up guardrails\n\nTask: A1\nStage: Plan\n').length);
  assert.match(validateTrailers('Task: A1\nStage: Plan\n\nBody').join(' '), /Task trailer/);
  assert.match(validateTrailers('Set up\n\nTask: A1\nTask: A2\nStage: Plan\n').join(' '), /Task trailer/);
  assert.match(validateTrailers('Set up\n\nTask: A1\nStage: \n').join(' '), /Stage trailer/);
});

test('rejects common HTTP, socket, and DNS entry points before I/O', () => {
  const blocked = /Network access is disabled/;
  assert.throws(() => fetch('https://formproof.invalid'), blocked);
  assert.throws(() => connect({ host: '127.0.0.1', port: 1 }), blocked);
  assert.throws(() => lookup('formproof.invalid'), blocked);
});
