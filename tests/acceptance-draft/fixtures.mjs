export const scholarshipRule = { field: 'age', operator: '>=', value: 18, target: 'followup', visible: true };

export const verdicts = { verified: 'Verified', counterexample: 'Counterexample', inconclusive: 'Inconclusive', unsupported: 'Unsupported' };
export const coverage = { complete: true, noMatch: 'no_matching_applicant', exhausted: 'budget_exhausted' };
export const scholarshipExpectations = {
  original: { verdict: verdicts.counterexample, answers: { age: 18 }, source: 'survey!D3' },
  partial: { verdict: verdicts.counterexample, answers: { age: 19 }, source: 'survey!D3' },
  engineVersion: '1.2.0',
};

export function row(type, name = '', { relevant = '', required = '', constraint = '', calculation = '' } = {}) {
  return [type, name, name, relevant, required, constraint, calculation];
}

export function workbook(...rows) {
  return {
    survey: [['type', 'name', 'label', 'relevant', 'required', 'constraint', 'calculation'], ...rows],
    choices: [
      ['list_name', 'name', 'label'],
      ['yn', 'yes', 'Yes'], ['yn', 'no', 'No'],
      ['routes', 'local', 'Local'], ['routes', 'remote', 'Remote'],
    ],
  };
}

export function age(constraint = '. >= 17 and . <= 19', required = 'yes') {
  return row('integer', 'age', { required, constraint });
}

export function followup(relevant = '${age} >= 18', options = {}) {
  return row('select_one yn', 'followup', { ...options, relevant });
}

export function scholarship(relevant = '${age} > 18', constraint, required) {
  return workbook(age(constraint, required), followup(relevant));
}

function defect(name, form, expected, rule = scholarshipRule) {
  return { name, form, rule, expected };
}

export function integerBoundsForm(constraint = '') {
  const { survey } = workbook(age(constraint), row('integer', 'followup', { constraint: '. = 0' }));
  return { survey };
}

export const missingIntegerBounds = defect('D21 neither age bound is declared', integerBoundsForm(),
  { verdict: 'Inconclusive', reason: 'incomplete_domain', field: 'age', missingBound: 'both' });

export const defectFixtures = [
  // Protects the lower inclusive edge of scholarship eligibility (PRD AC-4.1, S16).
  defect('D01 strict scholarship threshold', scholarship(), scholarshipExpectations.original),
  // Protects applicants above the first repaired birthday (S18).
  defect('D02 birthday-only repair', scholarship('${age} = 18'), scholarshipExpectations.partial),
  // Protects the separately confirmed expectation that underage applicants see no follow-up (S09).
  defect('D03 follow-up exposed to underage applicants', scholarship(''),
    { verdict: 'Counterexample', answers: { age: 17 } },
    { ...scholarshipRule, operator: '<', visible: false }),
  // Protects against vacuous verification when the workbook rules out all eligible ages (S13).
  defect('D04 age cap excludes every eligible applicant', scholarship('${age} >= 18', '. >= 15 and . <= 17'),
    { verdict: 'Inconclusive', reason: 'no_matching_applicant', source: 'survey!F2' }),
  // Protects against treating upper probes as exhaustive coverage (S14).
  defect('D05 missing upper age bound', scholarship('${age} >= 18', '. >= 17'),
    { verdict: 'Inconclusive', reason: 'incomplete_domain', field: 'age', missingBound: 'upper' }),
  // Protects against treating the lowest probe as a valid lower bound (S14).
  defect('D06 missing lower age bound', scholarship('${age} <= 18', '. <= 19'),
    { verdict: 'Inconclusive', reason: 'incomplete_domain', field: 'age', missingBound: 'lower' },
    { ...scholarshipRule, operator: '<=' }),
  // Protects reporting an independently replayed defect in an unbounded domain (S14).
  defect('D07 missing upper bound with a real violation', scholarship('${age} > 18', '. >= 17'),
    { verdict: 'Counterexample', answers: { age: 18 }, source: 'survey!D3' }),
  // Protects source reporting when a workbook reference cannot bind (S01, S10).
  defect('D08 misspelled relevance reference', scholarship('${ag} >= 18'),
    { verdict: 'Unsupported', source: 'survey!D3' }),
  // Protects against assuming an optional answer is present whenever a workbook comparison runs (X2).
  defect('D09 workbook comparison reads optional age', scholarship('${age} >= 18', undefined, 'no'),
    { verdict: 'Unsupported', source: 'survey!D3' }),
  // Protects support checking through a target ancestor's value source (S10).
  defect('D10 calculated gate upstream of the target', workbook(age(),
    row('calculate', 'flag', { calculation: '1' }), row('begin group', 'outer', { relevant: '${flag} = 1' }),
    followup(''), row('end group')),
    { verdict: 'Unsupported', source: 'survey!G3' }),
  // Protects static support checking of both Boolean operands (syntax matrix, Composition).
  defect('D11 excluded function in a redundant disjunction',
    scholarship('${age} >= 17 or contains(${age}, 8)'),
    { verdict: 'Unsupported', source: 'survey!D3' }),
  // Protects against projecting away a disconnected field with no legal completion (S08, S11).
  defect('D12 disconnected contradictory required field', workbook(age(), followup(),
    row('integer', 'seats', { required: 'yes', constraint: '. > 0 and . <= 0' })),
    { verdict: 'Inconclusive', reason: 'no_matching_applicant', source: 'survey!F4' }),
  // Protects the support boundary for unknown validation on a required, disconnected field (S11).
  defect('D13 disconnected field requires external validation', workbook(age(), followup(),
    row('integer', 'seats', { required: 'yes', constraint: "pulldata('registry', 'allowed', 'seat', .) = 'yes'" })),
    { verdict: 'Unsupported', source: 'survey!F4' }),
  // Protects against overlooking constraints on other fields that rule out otherwise eligible ages (S10).
  defect('D14 another field forbids all matching ages', workbook(age(), followup(),
    row('integer', 'seats', { required: 'yes', constraint: '. = 1 and ${age} < 18' })),
    { verdict: 'Inconclusive', reason: 'no_matching_applicant', source: 'survey!F4' }),
  // Protects completing a legal failure without answering a hidden required question (S04).
  defect('D15 required follow-up has a constraint but is hidden', workbook(age(),
    followup('${age} > 18', { required: 'yes', constraint: ". = 'yes'" })),
    { verdict: 'Counterexample', answers: { age: 18 }, source: 'survey!D3' }),
  // Protects a nested question’s effective relevance when only its grandparent hides it (S03).
  defect('D16 outer group hides a nested eligible follow-up', workbook(age(),
    row('begin_group', 'outer', { relevant: '${age} > 18' }), row('begin group', 'inner'),
    followup('${age} >= 18'), row('end group'), row('end_group')),
    { verdict: 'Counterexample', answers: { age: 18 }, source: 'survey!D3' }),
  // Protects group targets and their inherited relevance (S03).
  defect('D17 nested target group inherits the wrong threshold', workbook(age(),
    row('begin group', 'outer', { relevant: '${age} > 18' }), row('begin group', 'inner'),
    followup(''), row('end group'), row('end group')),
    { verdict: 'Counterexample', answers: { age: 18 }, source: 'survey!D3' },
    { ...scholarshipRule, target: 'inner' }),
  // Protects case-sensitive comparison of offered codes, even against an unoffered literal (S02, S07).
  defect('D18 wrong case in a select comparison', workbook(
    row('select_one routes', 'route', { required: 'yes' }), followup('${route} = "Remote"')),
    { verdict: 'Counterexample', answers: { route: 'remote' }, source: 'survey!D3' },
    { ...scholarshipRule, field: 'route', operator: '=', value: 'remote' }),
  // Protects the whole-cell grammar when a valid prefix is followed by an unexpected token.
  defect('D19 trailing text after a valid comparison', scholarship('${age} >= 18 unexpected'),
    { verdict: 'Unsupported', source: 'survey!D3' }),
  // Protects the legality cone from unsupported field-to-field comparisons (syntax matrix, Presence and references).
  defect('D20 field-to-field comparison in a required constraint', workbook(age(), followup(),
    row('integer', 'seats', { required: 'yes', constraint: '. = ${age}' })),
    { verdict: 'Unsupported', source: 'survey!F4' }),
  // Protects against losing both missing sides of an integer domain diagnosis (issue #14, S14).
  missingIntegerBounds,
];
