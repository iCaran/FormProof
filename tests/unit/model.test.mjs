import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeRule, buildModel, Empty, evaluateApplicant, Inactive, matchesRule } from '../../packages/core/src/index.mjs';
import { age, defectFixtures, followup, row, scholarshipRule, workbook } from '../acceptance-draft/fixtures.mjs';

test('nested group relevance governs required and constrained answers', () => {
  const model = buildModel(workbook(age(), row('begin_group', 'outer', { relevant: '${age} >= 18' }),
    row('begin group', 'inner'), followup('${age} > 18', { required: ' YES ', constraint: ". = 'yes'" }),
    row('end group'), row('end_group'), row('integer', 'optional', { constraint: '. > 0' })));
  const applicant = (years, ...answers) => evaluateApplicant(model, new Map([['age', years], ...answers]));
  for (const years of [17, 18, 19]) {
    const visible = years > 18;
    const result = applicant(years, ...(visible ? [['followup', 'yes']] : []));
    assert.equal(result.visibility.get('inner'), years >= 18);
    assert.equal(result.visibility.get('followup'), visible);
    assert.equal(result.answers.get('optional'), Empty);
    if (!visible) assert.equal(result.answers.get('followup'), Inactive);
    assert.equal(matchesRule(result, scholarshipRule), years >= scholarshipRule.value);
    assert.ok(!applicant(years, ['followup', 'Yes']));
  }
  assert.ok(!applicant(18, ['followup', 'yes']) && !applicant(19) && !applicant(19, ['followup', 'no']));
  assert.ok(!applicant(18.5) && !applicant(17, ['optional', 0]) && !applicant(18, ['inner', 'yes']));
});

test('subset checking reports exclusions at their source and retains legal completion work', () => {
  for (const { form, rule, expected, name } of defectFixtures.filter(({ expected }) => expected.verdict === 'Unsupported')) {
    const result = analyzeRule(buildModel(form), rule);
    assert.equal(result.verdict, expected.verdict, name);
    assert.ok(result.issues.some(({ source }) => source === expected.source), name);
  }
  const model = buildModel(workbook(age('. >= 0 and . <= 100'), followup(), row('integer', 'coupled', { constraint: '${age} < 18' }),
    row('integer', 'impossible', { required: 'true', constraint: '. > 0 and . <= 0' }),
    row('text', 'notes'), row('integer', 'open'), row('integer', 'optional', { constraint: 'excluded()' })));
  const result = analyzeRule(model, scholarshipRule);
  assert.ok(result.supported && result.cone.includes('coupled') && result.completion.includes('impossible'));
  assert.ok(result.integerClasses.get('age').some(({ lower, upper }) => lower < upper));
  assert.ok(!result.integerClasses.get('impossible').length && !result.integerClasses.get('open'));
  assert.ok(result.fixedBlank.has('notes') && result.fixedBlank.has('optional'));
  assert.ok(!evaluateApplicant(model, new Map([['age', 18]])));
  const optionalRule = { ...scholarshipRule, field: 'route', operator: '!=', value: 'local' };
  const optional = buildModel(workbook(row('select_one routes', 'route'), followup('')));
  assert.ok(!matchesRule(evaluateApplicant(optional, new Map()), optionalRule));
});
