import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { analyzeRule, buildModel, evaluateApplicant, matchesRule } from '../../packages/core/src/index.mjs';
import { row, workbook } from '../acceptance-draft/fixtures.mjs';
import { sampleSize } from '../fixtures/mutation-sample.mjs';

const operations = { '=': (a, b) => a === b, '!=': (a, b) => a !== b, '<': (a, b) => a < b,
  '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b };
const comparison = fc.tuple(fc.constantFrom(...Object.keys(operations)), fc.integer({ min: -6, max: 6 }));
const values = (lower, upper) => Array.from({ length: Math.max(0, upper - lower + 1) }, (_, i) => lower + i);

test('integer class representatives agree with exhaustive legal, matching and visible outcomes', () => {
  const endpoint = fc.integer({ min: -5, max: 5 });
  fc.assert(fc.property(endpoint, endpoint, comparison, comparison, comparison,
    (lower, upper, [legalOp, l], [gateOp, g], [operator, value]) => {
      const model = buildModel(workbook(row('integer', 'x', { required: 'yes', constraint: `. > ${lower - 1} and . <= ${upper}` }),
        row('integer', 'y', { required: 'yes', constraint: '${y} >= 0 and . < 5 and ${x} ' + `${legalOp} ${l}` }),
        row('begin group', 'target', { relevant: 'not(${y} ' + `${gateOp} ${g})` }), row('end group')));
      const rule = { field: 'x', operator, value, target: 'target', visible: true };
      const result = analyzeRule(model, rule);
      assert.ok(result.supported);
      const xClasses = result.integerClasses.get('x');
      const yClasses = result.integerClasses.get('y');
      assert.deepEqual(xClasses.flatMap((c) => values(c.lower, c.upper)), values(lower, upper));
      assert.deepEqual(yClasses.flatMap((c) => values(c.lower, c.upper)), values(0, 4));
      function observe(x, y) {
        const applicant = evaluateApplicant(model, new Map([['x', x], ['y', y]]));
        return applicant && [matchesRule(applicant, rule), applicant.visibility.get(rule.target)];
      }
      for (const x of values(lower, upper)) for (const y of values(0, 4)) {
        const expected = operations[legalOp](x, l) ? [operations[operator](x, value), !operations[gateOp](y, g)] : null;
        assert.deepEqual(observe(x, y), expected);
        assert.deepEqual(observe(xClasses.find((c) => c.lower <= x && x <= c.upper).representative,
          yClasses.find((c) => c.lower <= y && y <= c.upper).representative), expected);
      }
    }), { seed: 491613, numRuns: sampleSize(1000) });
});
