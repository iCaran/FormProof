import assert from 'node:assert/strict';
import test from 'node:test';
import { buildModel, checkForm, parseRule, verifyRule } from '../../packages/core/src/index.mjs';
import { age, coverage, followup, row, scholarship, scholarshipRule, verdicts, workbook } from '../acceptance-draft/fixtures.mjs';

test('Policy text binds typed comparisons and consumes the whole statement', () => {
  const text = 'when age >= 18 then followup must be visible';
  assert.deepEqual(parseRule(text), scholarshipRule);
  assert.ok(parseRule("if age >= 18 and route = 'local', followup must be hidden").and.length);
  for (const invalid of [text + ' later', text.replace('18', '018'), text.replace('18', '18 and')]) {
    assert.throws(() => parseRule(invalid), SyntaxError);
  }
});

test('A replayed applicant has source-linked trace and rejected replay suppresses it', async () => {
  const model = buildModel(scholarship());
  const replay = async (answers) => ({ legal: answers.age === scholarshipRule.value, matches: true,
    visible: false, answers, engineVersion: 'boundary-oracle' });
  const result = await verifyRule(model, scholarshipRule, { replay });
  assert.equal(result.verdict, verdicts.counterexample);
  assert.ok(result.counterexample.trace.some((step) => step.source === model.nodes.get('followup').relevant.cell.source && !step.result));
  const rejected = await verifyRule(model, scholarshipRule, { replay: async () => ({ legal: false }) });
  assert.equal(rejected.verdict, verdicts.inconclusive);
  assert.ok(!('counterexample' in rejected));
});

test('A replay must confirm the same applicant, policy and visibility before publishing a failure', async () => {
  const model = buildModel(scholarship());
  const failures = [
    (answers) => ({ matches: false, answers }), (answers) => ({ visible: true, answers }),
    (answers) => ({ engineVersion: '', answers }), () => ({ answers: {} }),
    (answers) => ({ answers: { ...answers, age: answers.age + 1 } }),
    (answers) => ({ answers: { years: answers.age } }),
  ];
  for (const fail of failures) {
    const result = await verifyRule(model, scholarshipRule, { replay: async (answers) => ({
      legal: true, matches: true, visible: !scholarshipRule.visible, engineVersion: 'test-replay', ...fail(answers),
    }) });
    assert.equal(result.verdict, verdicts.inconclusive);
    assert.ok(result.reason === 'replay_disagreement' && !Object.hasOwn(result, 'counterexample'));
  }
  for (const [name, reason] of [['TimeoutError', 'replay_timeout'], ['Error', 'replay_error']]) {
    const replay = async () => { throw Object.assign(new Error('Replay failed'), { name }); };
    const result = await verifyRule(model, scholarshipRule, { replay });
    assert.equal(result.verdict, verdicts.inconclusive);
    assert.equal(result.reason, reason);
    assert.ok(!Object.hasOwn(result, 'counterexample'));
  }
});

test('Node and time stops cannot publish a proof or a late replay', async () => {
  const model = buildModel(scholarship('\${age} >= 18'));
  const complete = await verifyRule(model, scholarshipRule);
  assert.equal(complete.verdict, verdicts.verified);
  const limited = await verifyRule(model, scholarshipRule, { maxNodes: complete.visited - 1 });
  assert.equal(limited.verdict, verdicts.inconclusive);
  assert.equal(limited.reason, coverage.exhausted);
  const maxTimeMs = 10;
  let clock = 0;
  const late = await verifyRule(buildModel(scholarship()), scholarshipRule, {
    maxTimeMs, now: () => clock,
    replay: async (answers) => {
      clock = maxTimeMs;
      return { answers, legal: true, matches: true, visible: !scholarshipRule.visible, engineVersion: 'test-replay' };
    },
  });
  assert.equal(late.verdict, verdicts.inconclusive);
  assert.equal(late.reason, coverage.exhausted);
  assert.ok(!Object.hasOwn(late, 'counterexample'));
});

test('Generic scan distinguishes hidden required fields and blocked interview prefixes', () => {
  const model = buildModel(workbook(age(), followup('\${age} < 17', { required: 'yes' }),
    row('select_one yn', 'blocked', { required: 'yes', constraint: ". = 'missing'" })));
  const result = checkForm(model);
  assert.ok(result.complete);
  for (const kind of ['unreachable', 'required_never_shown', 'contradictory', 'dead_end']) {
    assert.ok(result.findings.some((finding) => finding.kind === kind));
  }
  assert.ok(result.findings.find(({ kind }) => kind === 'dead_end').prefix.answers.age);
  assert.ok(!checkForm(model, { maxNodes: 1 }).complete);
});

test('An open integer domain can extend an independent policy but cannot prove coverage inside its cone', async () => {
  const serial = row('integer', 'serial', { required: 'yes' });
  const outside = await verifyRule(buildModel(workbook(age(), followup(), serial)), scholarshipRule);
  assert.equal(outside.verdict, verdicts.verified);
  assert.ok(Number.isInteger(outside.match.serial));
  const inside = await verifyRule(buildModel(workbook(age('. >= 17'), followup())), scholarshipRule);
  assert.equal(inside.verdict, verdicts.inconclusive);
  assert.ok(inside.fields.includes(scholarshipRule.field));
});

