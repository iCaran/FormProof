import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Empty, ExpressionSyntaxError, Inactive, Unassigned, evaluateExpression, isChoiceCode, parseExpression, parseRule, printExpression,
} from '../../packages/core/src/index.mjs';

test('precedence, multiline whitespace, grouping, negation and dot compose', () => {
  const answers = new Map([['age', 18], ['route', 'local']]);
  const a = '${age} >= 18';
  const b = ". = 'remote'";
  const c = '${route} != "legacy"';
  assert.ok(evaluateExpression(parseExpression(`${a}\r\nor\t${b} and not(${c})`, 'constraint'), answers, 'local'));
  assert.ok(!evaluateExpression(parseExpression(`(${a} or ${b}) and not(${c})`, 'constraint'), answers, 'local'));
  assert.ok(evaluateExpression(parseExpression(' \r\n\t'), new Map()));
  const rightGrouped = parseExpression(`${a} and (${c} and ${a})`);
  assert.deepEqual(parseExpression(printExpression(rightGrouped)), rightGrouped);
});

test('blank literals round-trip in workbook expressions and never become choice codes', () => {
  for (const operator of ['=', '!=']) {
    const expression = parseExpression('. ' + operator + ' ""', 'constraint');
    assert.deepEqual(parseExpression(printExpression(expression), 'constraint'), expression);
    assert.throws(() => evaluateExpression(expression, new Map(), Unassigned), /unassigned/);
    assert.throws(() => evaluateExpression(parseExpression("${missing} " + operator + " ''"), new Map()), /Unbound/);
    assert.throws(() => parseRule("when route " + operator + " '' then followup must be visible"), SyntaxError);
  }
  assert.ok(!isChoiceCode(''));
});

test('invalid source, operand, placement and trailing syntax carry exact spans', () => {
  for (const [source, token] of [
    ['. = 3', '.'], ['${bad-name} = 3', '${bad-name}'], [' ( ${age} = 3 ', ''],
    ['${age} = 01', '01'], ['${age} = -0', '-0'], ['${age} = 2e3', '2e3'],
    ['${age} = 3.0', '3.0'], ['${age} = +2', '+'], ['${age} = 1000000000', '1000000000'],
    ['${age} = ${x}', '${x}'], ["${route} < 'no'", "'no'"], ["${route} = 'Infinity'", "'Infinity'"],
    ["${age} < ''", "''"], ["${route} != ' '", "' '"],
    ['${age} = 3 trailing @', 'trailing'], ['not ${age} = 3', '${age}'],
  ]) {
    const start = token ? source.lastIndexOf(token) : source.length;
    assert.throws(() => parseExpression(source), error =>
      error instanceof ExpressionSyntaxError && error.start === start && error.end === start + token.length, source);
  }
});

test('unavailable answers and bad operand types fail before producing a Boolean', () => {
  const expression = parseExpression('${age} = 17 or not(${route} = "yes")');
  const answers = new Map([['age', 17]]);
  assert.throws(() => evaluateExpression(expression, answers), /Unbound question route/);
  for (const state of [Empty, Inactive, Unassigned]) {
    answers.set('route', state);
    assert.throws(() => evaluateExpression(expression, answers), new RegExp(state.description));
  }
  answers.set('route', 0);
  assert.throws(() => evaluateExpression(expression, answers), TypeError);
  assert.ok(evaluateExpression(parseExpression('. = 0', 'constraint'), answers, 0));
});

test('oversized cells, excessive tokens and nested predicates are bounded', () => {
  const comparison = '${age}=0';
  assert.throws(() => parseExpression(' '.repeat(8193)), /character limit/);
  assert.throws(() => parseExpression((comparison + ' or ').repeat(140) + comparison), /token limit/);
  assert.throws(() => parseExpression('('.repeat(65) + comparison + ')'.repeat(65)), /nesting limit/);
  const flat = parseExpression((comparison + ' or ').repeat(100) + comparison);
  assert.deepEqual(parseExpression(printExpression(flat)), flat);
});
