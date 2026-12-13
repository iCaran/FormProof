import { isDeepStrictEqual } from 'node:util';
import { buildModel, verifyRule, type ConfirmedRule, type RuleVerdict } from '../../core/src/index.mjs';
import { enumerate, type GeneratedCase, type Predicate } from './oracle.ts';

function print(tree?: Predicate): string {
  if (!tree) return '';
  if (tree.kind === 'not') return `not(${print(tree.operand)})`;
  if (tree.kind !== 'compare') return `(${print(tree.left)}) ${tree.kind} (${print(tree.right)})`;
  const field = '${' + tree.field + '}';
  return `${field} ${tree.operator} ${typeof tree.value === 'number' ? tree.value : `'${tree.value}'`}`;
}

export function toWorkbook({ form, rule }: GeneratedCase) {
  const survey = [['type', 'name', 'label', 'relevant', 'required', 'constraint']];
  const choices = [['list_name', 'name', 'label']];
  function visit(parent?: string) {
    for (const row of form.filter(question => question.parent === parent)) {
      const { name, kind, relevant } = row;
      const prefix = [name, name, print(relevant)];
      if (kind === 'group') {
        survey.push(['begin group', ...prefix]);
        visit(name);
        survey.push(['end group']);
      } else {
        const bounds = kind === 'integer' ? [`. >= ${row.bounds[0]}`, `. <= ${row.bounds[1]}`] : [];
        if (row.constraint) bounds.push(`(${print(row.constraint)})`);
        if (kind === 'choice') for (const code of row.codes) choices.push([name, code, code]);
        survey.push([kind === 'integer' ? kind : `select_one ${name}`, ...prefix,
          row.required ? 'yes' : 'no', bounds.join(' and ')]);
      }
    }
  }
  visit();
  const [{ field, operator, value }, ...rest] = rule.conditions;
  const policy: ConfirmedRule = { field, operator, value, and: rest.map(({ field, operator, value }) =>
    ({ field, operator, value })), target: rule.target, visible: rule.visible };
  return { workbook: { survey, choices }, policy };
}

export async function compare(input: GeneratedCase) {
  const { matching, violating } = enumerate(input.form, input.rule);
  const expected = violating.length ? 'Counterexample' : matching.length ? 'Verified' : 'Inconclusive';
  const witness = violating[0] ?? matching[0] ?? null;
  const { workbook, policy } = toWorkbook(input);
  let actual: RuleVerdict;
  try { actual = await verifyRule(buildModel(workbook), policy); }
  catch (error) {
    return { mismatch: `engine:${error instanceof Error ? error.name : typeof error}`, expected, witness,
      actual: String(error) };
  }
  const invalid = actual.verdict === 'Counterexample' && (!violating.some(({ answers, visible }) =>
    isDeepStrictEqual(answers, actual.counterexample.answers) && visible === actual.counterexample.observedVisible) ||
    actual.counterexample.expectedVisible !== policy.visible || !actual.counterexample.engineVersion) ||
    actual.verdict === 'Verified' && (actual.complete !== true ||
      !matching.some(({ answers }) => isDeepStrictEqual(answers, actual.match)));
  const detail = actual.verdict === 'Inconclusive' ? `${actual.verdict}/${actual.reason}` : actual.verdict;
  const mismatch = actual.verdict !== expected || (actual.verdict === 'Inconclusive' && actual.reason !== 'no_matching_applicant')
    ? `${expected}:${detail}` : invalid ? `${expected}:invalid witness` : undefined;
  return { mismatch, expected, witness, actual };
}
