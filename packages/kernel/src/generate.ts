import type { Comparison, GeneratedCase, Operator, Predicate, Question } from './oracle.ts';

/** A 32-bit linear congruential generator. Use the high bits when choosing from small ranges. */
export function generate(seed: number): GeneratedCase {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Expected a uint32 seed');
  let state = seed;
  const draw = (size: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state / 0x100000000 * size);
  };
  const pick = <T>(values: readonly T[]) => values[draw(values.length)];
  const integerOps: Operator[] = ['=', '!=', '<', '<=', '>', '>='];
  const anchor: Question = { kind: 'integer', name: 'q0', required: true, bounds: [draw(3) - 2, draw(3)] };
  const route: Question = { kind: 'choice', name: 'q1', required: true, codes: ['yes', 'no'] };
  const fields: Array<Exclude<Question, { kind: 'group' }>> = [anchor, route];
  const form: Question[] = [...fields];
  const test = (question: typeof fields[number]): Comparison => ({
    kind: 'compare', field: question.name, operator: question.kind === 'integer' ? pick(integerOps) : pick(['=', '!=']),
    value: question.kind === 'integer' ? draw(7) - 3 : pick(question.codes),
  });
  const source = () => test(pick([anchor, route]));
  const predicate = (first: Comparison): Predicate => {
    switch (draw(5)) {
      case 0: return { kind: 'and', left: first, right: source() };
      case 1: return { kind: 'or', left: first, right: source() };
      case 2: return { kind: 'not', operand: first };
      default: return first;
    }
  };
  const count = 4 + draw(3);
  let parent: string | undefined;
  for (let i = 2; i < count; i++) {
    if (draw(4) === 0) {
      form.push({ kind: 'group', name: `g${i}`, parent, relevant: predicate(source()) });
      parent = `g${i}`;
    }
    const base = { name: `q${i}`, parent, required: draw(2) === 0,
      relevant: draw(3) === 0 ? predicate(source()) : undefined };
    const field: typeof fields[number] = draw(2) === 0
      ? { ...base, kind: 'integer', bounds: [draw(3) - 2, draw(3)] }
      : { ...base, kind: 'choice', codes: ['yes', 'no'] };
    if (draw(2) === 0) field.constraint = predicate(test(field));
    form.push(field);
    fields.push(field);
  }
  return { form, rule: { target: pick(form.slice(2)).name, visible: draw(2) === 0,
    conditions: [test(pick(fields)), ...Array.from({ length: draw(3) }, () => test(pick(fields)))] } };
}
