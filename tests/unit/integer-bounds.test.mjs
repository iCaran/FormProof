import assert from 'node:assert/strict';
import test from 'node:test';
import { buildModel, verifyRule } from '../../packages/core/src/index.mjs';
import { integerBoundsForm, missingIntegerBounds } from '../acceptance-draft/integer-bounds.mjs';

test('The issue #14 fixture is inconclusive until both integer bounds are declared', async () => {
  const { form, rule, expected } = missingIntegerBounds;
  for (const candidate of [form, integerBoundsForm('. >= 17'), integerBoundsForm('. <= 19')]) {
    const result = await verifyRule(buildModel(candidate), rule);
    assert.partialDeepStrictEqual(result, {
      verdict: expected.verdict,
      reason: expected.reason,
      fields: [expected.field],
    });
  }

  const bounded = await verifyRule(buildModel(integerBoundsForm('. >= 17 and . <= 19')), rule);
  assert.partialDeepStrictEqual(bounded, { verdict: 'Verified', complete: true, match: { age: 18 } });
});
