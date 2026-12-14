import type { Comparison, GeneratedCase, Predicate, TinyRule } from './oracle.ts';

function* rewrite(tree: Predicate, edit: (node: Predicate) => Iterable<Predicate>): Generator<Predicate> {
  yield* edit(tree);
  if (tree.kind === 'not') {
    for (const operand of rewrite(tree.operand, edit)) yield { ...tree, operand };
  } else if (tree.kind !== 'compare') {
    for (const left of rewrite(tree.left, edit)) yield { ...tree, left };
    for (const right of rewrite(tree.right, edit)) yield { ...tree, right };
  }
}

function* dropClause(tree: Predicate) {
  if (tree.kind === 'and' || tree.kind === 'or') { yield tree.left; yield tree.right; }
}

/** Each variant applies one mutation to one node of a rule predicate. */
export function mutations(tree: Predicate, extra?: (node: Comparison) => Iterable<Comparison>) {
  return rewrite(tree, function* (node) {
    yield* dropClause(node);
    if (node.kind === 'not') yield node.operand;
    if (node.kind === 'and') yield { ...node, kind: 'or' };
    if (node.kind !== 'compare') { yield { kind: 'not', operand: node }; return; }
    if (extra) yield* extra(node);
    const operators: Comparison['operator'][] = typeof node.value === 'number' ? ['>=', '<=', '>', '<', '=', '!='] : ['=', '!='];
    for (const operator of operators) if (operator !== node.operator) yield { ...node, operator };
    if (typeof node.value === 'number') for (const delta of [-1, 1]) {
      const value = node.value + delta;
      if (Math.abs(value) <= 999_999_999) yield { ...node, value };
    }
    yield { kind: 'not', operand: node };
  });
}

function* smallerConstant(tree: Comparison): Generator<Comparison> {
  if (typeof tree.value === 'number' && tree.value !== 0) {
    yield { ...tree, value: 0 };
    if (Math.abs(tree.value) > 1) yield { ...tree, value: tree.value - Math.sign(tree.value) };
  }
}

function* smaller(tree: Predicate) {
  yield* dropClause(tree);
  if (tree.kind === 'not') yield tree.operand;
  if (tree.kind === 'compare') yield* smallerConstant(tree);
}

function reads(tree: Predicate | undefined, name: string): boolean {
  if (!tree) return false;
  if (tree.kind === 'compare') return tree.field === name;
  if (tree.kind === 'not') return reads(tree.operand, name);
  return reads(tree.left, name) || reads(tree.right, name);
}

function* reductions({ form, rule }: GeneratedCase): Generator<GeneratedCase> {
  for (const [i, question] of form.entries()) {
    const { name, parent } = question;
    const rest = form.filter((_, j) => j !== i);
    if (rule.target !== name && !rule.conditions.some(term => reads(term, name)) &&
      !rest.some(row => reads(row.relevant, name) || (row.kind !== 'group' && reads(row.constraint, name)))) {
      yield { form: rest.map(row => row.parent === name ? { ...row, parent } : row), rule };
    }
    if (question.kind === 'integer') {
      const [lo, hi] = question.bounds;
      const bounds: [number, number][] = [[lo + 1, hi], [lo, hi - 1]];
      if (lo < hi) for (const range of bounds) {
        yield { form: form.map((row, j) => j === i ? { ...question, bounds: range } : row), rule };
      }
    }
    for (const key of ['relevant', 'constraint'] as const) {
      const tree = key === 'relevant' ? question.relevant : question.kind === 'group' ? undefined : question.constraint;
      if (!tree) continue;
      for (const value of [undefined, ...rewrite(tree, smaller)]) {
        yield { form: form.map((row, j) => j === i ? { ...row, [key]: value } : row), rule };
      }
    }
  }
  for (const [i, term] of rule.conditions.entries()) {
    const rest = rule.conditions.filter((_, j) => j !== i);
    const variants = [rest, ...Array.from(smallerConstant(term), change =>
      rule.conditions.map((item, j) => j === i ? change : item))];
    for (const [first, ...others] of variants) if (first) {
      const conditions: TinyRule['conditions'] = [first, ...others];
      yield { form, rule: { ...rule, conditions } };
    }
  }
}

export async function shrink(input: GeneratedCase, stillFails: (input: GeneratedCase) => boolean | Promise<boolean>) {
  for (const candidate of reductions(input)) {
    if (await stillFails(candidate)) return shrink(candidate, stillFails);
  }
  return input;
}
