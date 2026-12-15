import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { evaluateExpression, parseExpression, printExpression } from '../../packages/core/src/index.mjs';
import { pairs, seed } from '../fixtures/expression.mjs';
import { sampleSize } from '../fixtures/mutation-sample.mjs';

test('print and parse preserve the expression tree', () => {
  fc.assert(fc.property(pairs, ([ast]) => {
    assert.deepEqual(parseExpression(printExpression(ast), 'constraint'), ast);
  }), { seed, numRuns: sampleSize(1000) });
});

test('evaluation is deterministic across repeated runs, reparsing and answer insertion order', () => {
  fc.assert(fc.property(pairs, ([ast, values]) => {
    const parsed = parseExpression(printExpression(ast), 'constraint');
    const entries = Object.entries(values);
    const answers = new Map(entries);
    const expected = evaluateExpression(ast, answers, values.value);
    assert.equal(evaluateExpression(ast, answers, values.value), expected);
    assert.equal(evaluateExpression(parsed, new Map(entries.reverse()), values.value), expected);
  }), { seed, numRuns: sampleSize(1000) });
});
