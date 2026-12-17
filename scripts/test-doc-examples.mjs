import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { evaluateExpression, parseExpression } from '../packages/core/src/expression.ts';
import { buildModel, verifyRule } from '../packages/core/src/index.mjs';
import { scholarship, scholarshipRule } from '../tests/acceptance-draft/fixtures.mjs';

const readPlan = (name) => readFileSync(new URL(`../docs/plan/${name}.md`, import.meta.url), 'utf8');

test('the syntax guide cell expressions behave as described', () => {
  const markdown = readPlan('SUPPORTED_SYNTAX');
  const examples = [...markdown.matchAll(/^\| `(constraint|relevant)` \| `([^`]+)` \|/gmu)];
  const cases = [
    ['constraint', 'age', [[16, false], [17, true], [19, true], [20, false]]],
    ['relevant', 'age', [[17, false], [18, true]]],
    ['relevant', 'route', [['local', false], ['remote', true]]],
  ];
  assert.equal(examples.length, cases.length);
  for (const [index, [, column, source]] of examples.entries()) {
    const [expectedColumn, name, inputs] = cases[index];
    assert.equal(column, expectedColumn);
    const expression = parseExpression(source, column === 'constraint' ? 'constraint' : 'relevance');
    for (const [answer, expected] of inputs) {
      const answers = column === 'relevant' ? new Map([[name, answer]]) : new Map();
      assert.equal(evaluateExpression(expression, answers, answer), expected, source);
    }
  }
});

test('the semantics guide shows the four verdicts returned for its workbooks', async () => {
  const markdown = readPlan('SEMANTICS');
  const examples = [...markdown.matchAll(/^\| `([^`]+)` \| `([^`]+)` \| (\w+) \|\r?$/gmu)];
  assert.equal(examples.length, 4);
  assert.equal(new Set(examples.map(([, , , verdict]) => verdict)).size, 4);
  for (const [, constraint, relevant, verdict] of examples) {
    const result = await verifyRule(buildModel(scholarship(relevant, constraint)), scholarshipRule);
    assert.equal(result.verdict, verdict, relevant);
  }
});
