import assert from 'node:assert/strict';
import test from 'node:test';
import { buildModel, evaluateReplayApplicant, generateRespondents, respondentsCsv, verifyRule } from '../../packages/core/src/index.mjs';
import { applyRepair, searchRepairs } from '../../packages/kernel/src/repair.ts';
import { age, defectFixtures, followup, row, scholarship, scholarshipRule, verdicts, workbook } from '../acceptance-draft/fixtures.mjs';

test('respondents cover feasible outcomes, replay legally and each supply unique coverage', () => {
  const model = buildModel(workbook(age(), row('begin group', 'adults', { relevant: '${age} >= 18' }),
    followup('', { constraint: ". = 'yes'" }), row('end group')));
  const replay = (answers) => evaluateReplayApplicant(model, new Map(Object.entries(answers)));
  const outcomes = (applicant) => [...applicant.visibility].flatMap(([field, visible]) => [
    `${field}:${visible ? 'visible' : 'hidden'}`,
    ...(field === 'followup' && applicant.answers.get(field) === 'yes' ? [`${field}:constraint_satisfied`] : []),
    ...(field === 'age' ? [`${field}:constraint_satisfied`] : []),
  ]);
  const feasible = new Set([17, 18, 19].flatMap((age) => [{ age }, { age, followup: 'yes' }, { age, followup: 'no' }])
    .map(replay).filter(Boolean).flatMap(outcomes));
  const result = generateRespondents(model);
  assert.equal(result.verdict, verdicts.verified);
  assert.deepEqual(new Set(result.outcomes.map(({ field, kind }) => `${field}:${kind}`)), feasible);
  assert.deepEqual(new Set(result.respondents.flatMap(({ covers }) => covers)), new Set(result.outcomes.keys()));
  for (const { answers, covers } of result.respondents) {
    const applicant = replay(answers);
    assert.ok(applicant);
    assert.deepEqual(covers.map((id) => result.outcomes[id]).map(({ field, kind }) => `${field}:${kind}`), outcomes(applicant));
    assert.ok(covers.some((id) => result.respondents.filter((entry) => entry.covers.includes(id)).length === 1));
  }
  assert.deepEqual(generateRespondents(model), result);
  const csv = respondentsCsv(result).trimEnd().split('\r\n').slice(1).map((line) => line.split(','));
  assert.deepEqual(csv, result.respondents.map(({ answers }) => result.fields.map((name) => String(answers[name] ?? ''))));
  assert.equal(generateRespondents(model, { maxNodes: 1 }).verdict, verdicts.inconclusive);
  assert.equal(generateRespondents(buildModel(scholarship(undefined, '. >= 17'))).verdict, verdicts.inconclusive);
});

// Check intended routing on both sides of the boundary, with legal completions for the legality defects.
function correctRevision({ name, rule, form }, edits) {
  const model = buildModel(applyRepair(form, edits));
  const replay = (answers) => evaluateReplayApplicant(model, new Map(Object.entries(answers)))?.visibility.get(rule.target);
  if (rule.field === 'route') return replay({ route: 'remote' }) === true && replay({ route: 'local' }) === false;
  const id = Number(name.slice(1, 3));
  const ages = id === 4 ? [15, 16, 17, 18] : id === 6 ? [-999_999_999, 17, 18, 19] :
    [5, 7].includes(id) ? [17, 18, 19, 999_999_999] : [17, 18, 19];
  return ages.every((age) => {
    const visible = rule.operator === '<=' ? age <= rule.value : age >= rule.value;
    const answers = { age, ...(id === 12 && { seats: 0 }), ...(id === 14 && { seats: 1 }),
      ...(id === 15 && visible && { followup: 'yes' }) };
    return replay(answers) === visible;
  });
}

test('top three receipt-backed repairs fix at least 80% of the existing defect fixtures', async (t) => {
  const missed = [];
  for (const fixture of defectFixtures) {
    const { candidates, baseline } = await searchRepairs(fixture.form, [fixture.rule]);
    assert.equal(baseline[0].verdict, fixture.expected.verdict);
    assert.ok(candidates.length <= 3 && candidates.every(({ distance, edits }, i) =>
      edits.length <= distance && distance >= (candidates[i - 1]?.distance ?? 1) && distance <= 2));
    for (const { edits, receipt } of candidates) {
      const model = buildModel(applyRepair(fixture.form, edits));
      const [check] = receipt.checks;
      assert.deepEqual(check.before, baseline[0]);
      assert.deepEqual(check.after, await verifyRule(model, fixture.rule, { maxNodes: receipt.maxNodes }));
      assert.equal(check.after.verdict, verdicts.verified);
    }
    if (!candidates.some(({ edits }) => correctRevision(fixture, edits))) missed.push(fixture.name);
    if (fixture.name.startsWith('D07 ')) assert.ok(candidates.length && candidates.every(({ distance }) => distance === 2));
  }
  const score = `${defectFixtures.length - missed.length}/${defectFixtures.length}`;
  t.diagnostic(`${score} correct within the top three. Missed ${missed.join(', ')}`);
  assert.ok(missed.length <= defectFixtures.length * 0.2, `${score} correct. Missed ${missed.join(', ')}`);
});

test('every repair checks passing policies and rejects regressions and exhausted proofs', async () => {
  const rules = [scholarshipRule, { ...scholarshipRule, operator: '<', visible: false }];
  const form = scholarship();
  const { candidates } = await searchRepairs(form, rules);
  assert.ok(candidates.length);
  for (const { receipt, edits } of candidates) {
    const model = buildModel(applyRepair(form, edits));
    assert.deepEqual(receipt.checks.map(({ rule }) => rule), rules);
    assert.equal(receipt.checks[1].before.verdict, verdicts.verified);
    for (const [i, check] of receipt.checks.entries()) {
      assert.equal(check.after.verdict, verdicts.verified);
      assert.deepEqual(check.after, await verifyRule(model, rules[i]));
    }
  }
  const conflicting = { ...scholarshipRule, operator: '=', visible: false };
  assert.ok(!(await searchRepairs(form, [scholarshipRule, conflicting])).candidates.length);
  assert.ok(!(await searchRepairs(form, rules, { maxNodes: 0 })).candidates.length);
});

test('respondent coverage preserves the first equivalent profile and excludes group columns', () => {
  const lower = 17;
  const years = age(`. >= ${lower} and . <= 19`);
  const section = row('begin group', 'section');
  const answer = row('select_one yn', 'answer', { required: 'yes', constraint: ' ' });
  const form = workbook(years, section, answer, row('end group'));
  const result = generateRespondents(buildModel(form));
  assert.deepEqual(result.fields, [years[1], answer[1]]);
  assert.deepEqual(result.outcomes.map(({ field, kind }) => [field, kind]), [
    [years[1], 'visible'], [years[1], 'constraint_satisfied'], [section[1], 'visible'], [answer[1], 'visible'],
  ]);
  assert.deepEqual(result.respondents, [{ answers: { [years[1]]: lower, [answer[1]]: form.choices[1][1] },
    covers: [...result.outcomes.keys()] }]);
  const unsupported = generateRespondents(buildModel(workbook(row('decimal', 'unsupported'))));
  assert.equal(unsupported.verdict, verdicts.unsupported);
  assert.ok(!unsupported.respondents.length);
});
