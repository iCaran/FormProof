import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildModel, checkScholarship, eligibleAge, scholarshipForm, verifyRule } from '../../packages/core/src/index.mjs';
import { age, followup, scholarshipRule, workbook } from '../acceptance-draft/fixtures.mjs';

test('the demo finds and replays the first eligible applicant hidden by the form', () => {
  const result = checkScholarship(scholarshipForm);
  assert.match(result.verdict, /^Counterexample$/);
  assert.match(result.replayEngines.join(', '), /^formproof-scholarship-replay\/\d+$/u);
  assert.equal(result.age, eligibleAge);
  assert.ok(result.age >= scholarshipForm.minAge && result.age <= scholarshipForm.maxAge);
  assert.ok(!(result.age > scholarshipForm.threshold));
});

test('the inclusive threshold requires complete coverage before verification', () => {
  const corrected = { ...scholarshipForm, operator: '>=' };
  const matches = corrected.maxAge - eligibleAge + 1;
  assert.match(checkScholarship(corrected).verdict, /^Verified$/);
  assert.match(checkScholarship(corrected, matches - 1).verdict, /^Inconclusive$/);
});

test('zero eligible applicants are inconclusive and unknown visibility is unsupported', () => {
  assert.match(checkScholarship({ ...scholarshipForm, maxAge: eligibleAge - 1 }).verdict, /^Inconclusive$/);
  assert.match(checkScholarship({ ...scholarshipForm, operator: '=' }).verdict, /^Unsupported$/);
});

test('the demo rejects non-integer bounds and explains unsupported input', () => {
  for (const field of ['minAge', 'maxAge', 'threshold']) {
    for (const value of [NaN, Infinity, eligibleAge + 0.5]) {
      const result = checkScholarship({ ...scholarshipForm, [field]: value });
      assert.match(result.verdict, /^Unsupported$/);
      assert.match(result.reason, /\S/);
    }
  }
});

test('the demo replays domain endpoints and explains both inconclusive stops', () => {
  const singleton = { ...scholarshipForm, minAge: eligibleAge, maxAge: eligibleAge };
  const result = checkScholarship(singleton);
  assert.match(result.verdict, /^Counterexample$/);
  assert.equal(result.age, singleton.minAge);
  for (const stopped of [checkScholarship({ ...singleton, maxAge: eligibleAge - 1 }),
    checkScholarship({ ...scholarshipForm, operator: '>=' }, 0)]) {
    assert.match(stopped.verdict, /^Inconclusive$/);
    assert.ok(!stopped.replayEngines.length);
    assert.match(stopped.reason, /\S/);
  }
});

test('the merged demo and XLSForm APIs agree across scholarship domain boundaries', async () => {
  for (const [minAge, maxAge] of [[eligibleAge - 1, eligibleAge + 1], [eligibleAge, eligibleAge],
    [eligibleAge + 1, eligibleAge + 1], [eligibleAge - 1, eligibleAge - 1]]) {
    for (const threshold of [eligibleAge - 1, eligibleAge, eligibleAge + 1]) {
      for (const operator of ['>', '>=']) {
        const form = { minAge, maxAge, threshold, operator };
        const demo = checkScholarship(form);
        for (const constraint of [`. >= ${minAge} and . <= ${maxAge}`,
          `. > ${minAge - 1} and . < ${maxAge + 1}`]) {
          const model = buildModel(workbook(age(constraint), followup(`\${age} ${operator} ${threshold}`)));
          const result = await verifyRule(model, scholarshipRule);
          assert.equal(result.verdict, demo.verdict, JSON.stringify({ form, constraint }));
          if (result.verdict === 'Counterexample') {
            const years = result.counterexample.answers.age;
            assert.ok(years >= Math.max(minAge, eligibleAge) && years <= maxAge);
            assert.ok(!(operator === '>' ? years > threshold : years >= threshold));
          }
        }
      }
    }
  }
});
