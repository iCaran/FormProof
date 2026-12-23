import { age, row, scholarshipRule, workbook } from './fixtures.mjs';

export function integerBoundsForm(constraint = '') {
  const { survey } = workbook(age(constraint), row('integer', 'followup', { constraint: '. = 0' }));
  return { survey };
}

// Protects against losing both missing sides of an integer domain diagnosis (issue #14, S14).
export const missingIntegerBounds = {
  name: 'D21 neither age bound is declared',
  form: integerBoundsForm(),
  rule: scholarshipRule,
  expected: { verdict: 'Inconclusive', reason: 'incomplete_domain', field: 'age', missingBound: 'both' },
};
