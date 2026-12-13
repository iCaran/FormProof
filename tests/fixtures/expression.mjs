import fc from 'fast-check';

const integer = fc.oneof(fc.integer({ min: -4, max: 4 }), fc.constantFrom(-999_999_999, 999_999_999));
const choice = fc.constantFrom('yes', 'no', 'YES', '_other');
const equality = fc.constantFrom('=', '!=');
const plainRecord = { noNullPrototype: true };
const comparison = fc.oneof(
  fc.record({ kind: fc.constant('compare'), source: fc.constantFrom('age', 'score', null),
    operator: fc.oneof(equality, fc.constantFrom('<', '<=', '>', '>=')), constant: integer }, plainRecord),
  fc.record({ kind: fc.constant('compare'), source: fc.constant('route'), operator: equality, constant: choice },
    plainRecord),
);

const { expression } = fc.letrec(tie => ({
  expression: fc.oneof({ maxDepth: 4, depthSize: 'small' }, comparison,
    fc.record({ kind: fc.constant('not'), operand: tie('expression') }, plainRecord),
    fc.record({ kind: fc.constantFrom('and', 'or'), left: tie('expression'), right: tie('expression') }, plainRecord)),
}));

export const seed = 5194827;
export const pairs = fc.tuple(expression, fc.record({ age: integer, score: integer, route: choice, value: integer }));
