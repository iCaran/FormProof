export type Value = number | string;
export type Operator = '=' | '!=' | '<' | '<=' | '>' | '>=';
export type Comparison = { kind: 'compare'; field: string; operator: Operator; value: Value };
export type Predicate = Comparison | { kind: 'not'; operand: Predicate } |
  { kind: 'and' | 'or'; left: Predicate; right: Predicate };
export type Question = { name: string; parent?: string; relevant?: Predicate } & (
  { kind: 'group' } |
  ({ required: boolean; constraint?: Predicate } &
    ({ kind: 'integer'; bounds: readonly [number, number] } | { kind: 'choice'; codes: readonly string[] }))
);
export type TinyRule = { conditions: readonly [Comparison, ...Comparison[]]; target: string; visible: boolean };
export type TinyForm = readonly Question[];
export type GeneratedCase = { form: TinyForm; rule: TinyRule };
type Observation = { answers: Record<string, Value>; visible: boolean };

function evaluate(tree: Predicate, answers: ReadonlyMap<string, Value>): boolean {
  switch (tree.kind) {
    case 'not': return !evaluate(tree.operand, answers);
    case 'and': return evaluate(tree.left, answers) && evaluate(tree.right, answers);
    case 'or': return evaluate(tree.left, answers) || evaluate(tree.right, answers);
    case 'compare': {
      const answer = answers.get(tree.field);
      if (answer === undefined) return false;
      if (tree.operator === '=') return answer === tree.value;
      if (tree.operator === '!=') return answer !== tree.value;
      if (typeof answer !== 'number' || typeof tree.value !== 'number') throw new TypeError('Expected integer operands');
      switch (tree.operator) {
        case '<': return answer < tree.value;
        case '<=': return answer <= tree.value;
        case '>': return answer > tree.value;
        case '>=': return answer >= tree.value;
      }
    }
  }
}

/** Enumerate complete tuples over declared domains, including a blank slot for every question. */
export function enumerate(form: TinyForm, rule: TinyRule) {
  const legal: Observation[] = [], matching: Observation[] = [], violating: Observation[] = [];
  const slots = form.flatMap(question => {
    if (question.kind === 'group') return [];
    const values: readonly Value[] = question.kind === 'choice' ? question.codes :
      Array.from({ length: question.bounds[1] - question.bounds[0] + 1 }, (_, i) => question.bounds[0] + i);
    return [{ name: question.name, values }];
  });
  const answers = new Map<string, Value>();
  function walk(index: number) {
    const slot = slots[index];
    if (slot) {
      walk(index + 1);
      for (const value of slot.values) {
        answers.set(slot.name, value);
        walk(index + 1);
      }
      answers.delete(slot.name);
      return;
    }
    const shown = new Map<string, boolean>();
    for (const question of form) {
      const { name, parent, relevant } = question;
      const visible = (parent === undefined || shown.get(parent) === true) && (!relevant || evaluate(relevant, answers));
      shown.set(name, visible);
      if (question.kind === 'group') continue;
      const value = answers.get(name);
      if (!visible && value !== undefined) return;
      if (visible && (value === undefined ? question.required :
        question.constraint && !evaluate(question.constraint, answers))) return;
    }
    const applicant = { answers: Object.fromEntries(answers), visible: shown.get(rule.target) === true };
    legal.push(applicant);
    if (!rule.conditions.every(condition => evaluate(condition, answers))) return;
    matching.push(applicant);
    if (applicant.visible !== rule.visible) violating.push(applicant);
  }
  walk(0);
  return { legal, matching, violating };
}
