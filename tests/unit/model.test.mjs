import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeRule, buildModel, Empty, evaluateApplicant, Inactive, matchesRule } from '../../packages/core/src/index.mjs';
import { age, defectFixtures, followup, row, scholarshipRule, workbook } from '../acceptance-draft/fixtures.mjs';

const issueAt = (feature, column, rowNumber, sheet = 'survey') => ({ feature, source: `${sheet}!${column}${rowNumber}` });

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

test('workbook headers, sparse rows and expression diagnostics keep their source coordinates', () => {
  assert.throws(() => buildModel({ survey: [['type', 'name', 'name']] }), /Invalid survey headers/);
  assert.throws(() => buildModel({ survey: [['type']] }), /Invalid survey headers/);
  const headers = ['type', 'name', 'relevant', ...Array(24).fill('')];
  const rows = [['  integer\t ', 'age', ''], ['integer', 'other', '${age} = @ or ${age} = 0', ...Array(24).fill(''), 'data']];
  const survey = [headers, [' \t\r\n'], ...rows];
  const model = buildModel({ survey });
  assert.deepEqual([...model.nodes.keys()], rows.map(([, name]) => name));
  assert.equal(model.nodes.get('age').domain.kind, rows[0][0].trim());
  assert.deepEqual(model.nodes.get('other').issues, [issueAt('Unnamed column', 'AB', survey.length)]);
  assert.deepEqual(model.nodes.get('other').relevant.issues,
    [issueAt(`Unexpected character at offset ${rows[1][2].indexOf('@')} (@)`, 'C', survey.length)]);
});

test('survey rows validate metadata, names, literal required flags and closing markers', () => {
  const form = workbook(row('begin group', 'outer'), row('end group', '', {
    relevant: '${age} = 0', required: 'yes', constraint: '. = 0',
  }), row('integer', 'extra', { required: 'if()' }), row('integer', 'optional', { required: ' FALSE ' }),
  row('begin_repeat', 'household'), row('end repeat'));
  form.survey[0].push('label::English', 'label_bad');
  form.survey[4].push('Label', 'extra content');
  const model = buildModel(form);
  const closingIssues = Object.keys({ D: 'relevant', E: 'required', F: 'constraint' }).map(column => `survey!${column}3`);
  const repeatIssues = form.survey.flatMap(([type], index) => type.includes('repeat') ? [`survey!A${index + 1}`] : []);
  assert.deepEqual(model.issues.map(({ source }) => source), [...closingIssues, ...repeatIssues]);
  assert.deepEqual(model.nodes.get('extra').issues, [issueAt('Nonliteral required', 'E', 4)]);
  assert.deepEqual(model.nodes.get('optional').issues, [issueAt(form.survey[0].at(-1), 'I', 5)]);
  assert.throws(() => buildModel(workbook(age(), age())), /Invalid or duplicate name at survey!B3/);
  assert.throws(() => buildModel(workbook(row('integer', 'bad-name'))), /Invalid or duplicate name at survey!B2/);
  assert.throws(() => buildModel(workbook(row('end group'))), /Unmatched group at survey!A2/);
});

test('question types fail closed and group markers enforce their own syntax', () => {
  const form = workbook(age(), row('begin group', 'outer', { required: 'yes', constraint: '. = 0' }),
    row('end group'), row('select_one \t yn', 'ok'), row('select_one missing', 'missing'),
    row('select_one yn', 'duplicate'), row('xselect_one yn', 'prefix'), row('select_one yn?', 'suffix'),
    row('text', 'blank'), row('text', 'required', { required: 'yes' }),
    row('text', 'gated', { relevant: '${age} = 18' }), row('text', 'constrained', { constraint: '. = 0' }),
    row('text', 'syntax', { relevant: 'not(', constraint: '(' }));
  form.choices.push(['yn', 'yes', 'Repeated']);
  const { nodes } = buildModel(form);
  assert.equal(nodes.get('outer').domain.kind, form.survey[2][0].split(' ').at(-1));
  assert.deepEqual(nodes.get('outer').issues, [issueAt('Group required', 'E', 3), issueAt('Group constraint', 'F', 3)]);
  assert.equal(nodes.get('ok').domain.kind, form.survey[4][0].split(' ')[0]);
  assert.deepEqual(nodes.get('duplicate').issues,
    [issueAt('Invalid or duplicate choice code', 'B', form.choices.length, 'choices')]);
  assert.deepEqual(nodes.get('missing').issues, [issueAt('Missing choice list', 'A', 6)]);
  assert.equal(nodes.get('blank').domain.kind, form.survey.find(([, name]) => name === 'blank')[0]);
  for (const name of ['prefix', 'suffix', 'required', 'gated', 'constrained', 'syntax']) {
    assert.match(nodes.get(name).domain.kind, /^opaque$/, name);
    assert.match(nodes.get(name).issues[0].feature, /^Unsupported type/, name);
  }
  assert.throws(() => buildModel(workbook(row('begin_group', 'outer'))), /Unclosed group at survey!A2/);
});

test('policy validation rejects invalid conjuncts and targets at their source', () => {
  const form = workbook(age(), row('select_one yn', 'choice'), followup(), row('text', 'notes'));
  const model = buildModel(form);
  const condition = (field, operator, value) => ({ field, operator, value });
  const bounds = [999_999_999, -999_999_999];
  for (const value of bounds) assert.ok(analyzeRule(model, { ...scholarshipRule, value }).supported);
  assert.ok(analyzeRule(model, { ...scholarshipRule, and: [condition('choice', '!=', 'yes')] }).supported);
  for (const [and, source] of [
    [condition('missing', '=', 0), 'rule.field'], [condition('age', '=', '18'), 'survey!A2'],
    [condition('age', '<', 17.5), 'survey!A2'], [condition('age', '=', bounds[0] + 1), 'survey!A2'],
    [condition('age', '==', 18), 'survey!A2'], [condition('choice', '>', 'yes'), 'survey!A3'],
    [condition('choice', '=', 1), 'survey!A3'], [condition('choice', '=', 'unknown'), 'survey!A3'],
  ]) assert.deepEqual(analyzeRule(model, { ...scholarshipRule, and: [and] }).issues, [{ feature: 'Invalid antecedent', source }]);
  for (const [target, source] of [['missing', 'rule.target'], ['notes', 'survey!A5']]) {
    assert.deepEqual(analyzeRule(model, { ...scholarshipRule, target }).issues, [{ feature: 'Invalid target', source }]);
  }
  const issue = { feature: 'Invalid workbook declaration', source: 'survey!A1' };
  const withImportIssue = { ...form, issues: [issue] };
  assert.deepEqual(analyzeRule(buildModel(withImportIssue), scholarshipRule).issues, withImportIssue.issues.slice());
});
