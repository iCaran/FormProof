import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkScholarship, eligibleAge, scholarshipForm } from '../../packages/core/src/index.mjs';

test('the demo finds and replays the first eligible applicant hidden by the form', () => {
  const result = checkScholarship(scholarshipForm);
  assert.match(result.verdict, /^Counterexample$/);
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
