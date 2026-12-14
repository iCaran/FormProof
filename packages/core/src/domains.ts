import { maxInteger, type Expression } from './expression.ts';

export type Comparison = Extract<Expression, { kind: 'compare' }>;
export type IntegerBounds = { lower?: number; upper?: number };
export type IntegerClass = { lower: number; upper: number; representative: number };

export function* comparisons(expression: Expression): Generator<Comparison> {
  switch (expression.kind) {
    case 'compare': yield expression; break;
    case 'not': yield* comparisons(expression.operand); break;
    case 'and':
    case 'or': yield* comparisons(expression.left); yield* comparisons(expression.right); break;
  }
}

export function integerBounds(expression: Expression, name: string): IntegerBounds {
  let lower = -Infinity;
  let upper = Infinity;
  const pending = [expression];
  for (const part of pending) {
    if (part.kind === 'and') pending.push(part.left, part.right);
    if (part.kind !== 'compare' || typeof part.constant !== 'number' ||
        (part.source !== null && part.source !== name)) continue;
    const { operator, constant } = part;
    if (operator === '>' || operator === '>=' || operator === '=') {
      lower = Math.max(lower, constant + Number(operator === '>'));
    }
    if (operator === '<' || operator === '<=' || operator === '=') {
      upper = Math.min(upper, constant - Number(operator === '<'));
    }
  }
  return { lower: Number.isFinite(lower) ? lower : undefined, upper: Number.isFinite(upper) ? upper : undefined };
}

/** Undefined means coverage is incomplete. An empty array proves there are no answered values. */
export function partitionIntegers({ lower, upper }: IntegerBounds, constants: Iterable<number>): IntegerClass[] | undefined {
  if (lower === undefined || upper === undefined || !Number.isSafeInteger(lower) || !Number.isSafeInteger(upper)) return;
  if (lower > upper) return [];
  if (lower < -maxInteger || upper > maxInteger) return;
  const cuts = new Set([lower, upper + 1]);
  for (const constant of constants) {
    if (!Number.isInteger(constant) || constant < lower || constant > upper) continue;
    cuts.add(constant).add(constant + 1);
  }
  const ordered = [...cuts].sort((a, b) => a - b);
  return ordered.slice(0, -1).map((start, i) => ({ lower: start, upper: ordered[i + 1] - 1, representative: start }));
}
