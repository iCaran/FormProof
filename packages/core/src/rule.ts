import { lexExpression, parseExpression } from './expression.ts';
import { type ConfirmedRule, type RuleCondition } from './subset.ts';

/** Parse a visibility implication such as when age >= 18 then followup must be visible. */
export function parseRule(text: string): ConfirmedRule {
  if (text.length > 8192) throw new SyntaxError('Rule exceeds character limit');
  const statement = /^[ \t\r\n]*(?:[Ww]hen|[Ii]f)[ \t\r\n]+(.+?)(?:[ \t\r\n]+then[ \t\r\n]+|,[ \t\r\n]*)([A-Za-z_][A-Za-z_0-9]*)[ \t\r\n]+must[ \t\r\n]+be[ \t\r\n]+(visible|shown|hidden)[ \t\r\n]*$/su.exec(text);
  if (!statement) throw new SyntaxError('Expected when CONDITION then FIELD must be visible or hidden');
  const [, antecedent, target, visibility] = statement;
  const tokens = [...lexExpression(antecedent)].map(({ text }) => text);
  const conditions: RuleCondition[] = [];
  for (let index = 0; index < tokens.length; index += 4) {
    const [field, operator, literal, join] = tokens.slice(index, index + 4);
    if (!literal || (join !== undefined && (join !== 'and' || index + 4 === tokens.length))) {
      throw new SyntaxError('Expected a comparison or a conjunction of comparisons');
    }
    const reference = field.startsWith('${') ? field : '${' + field + '}';
    const value = /^[A-Za-z_][A-Za-z_0-9]*$/u.test(literal) ? "'" + literal + "'" : literal;
    const condition = parseExpression(`${reference} ${operator} ${value}`);
    if (condition.kind !== 'compare' || condition.source === null) throw new SyntaxError('Expected a field comparison');
    if (condition.constant === '') throw new SyntaxError('Expected a nonempty policy operand');
    conditions.push({ field: condition.source, operator: condition.operator, value: condition.constant });
  }
  const [first, ...and] = conditions;
  if (!first) throw new SyntaxError('Expected a field comparison');
  return { ...first, ...(and.length ? { and } : {}), target, visible: visibility !== 'hidden' };
}
