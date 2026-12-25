import assert from 'node:assert/strict';
import test from 'node:test';
import { buildModel, verifyRule } from '../../packages/core/src/index.mjs';
import { renderReport } from '../../apps/cli/src/report.mjs';
import { coverage } from '../acceptance-draft/fixtures.mjs';
import { integerBoundsForm, missingIntegerBounds } from '../acceptance-draft/integer-bounds.mjs';

test('T2-06 | Incomplete-domain results and reports identify the missing integer bounds', async () => {
  const { form, rule, expected } = missingIntegerBounds;
  for (const [candidate, missingBound, sources] of [
    [integerBoundsForm('. >= 17'), 'upper', ['survey!F2']],
    [integerBoundsForm('. <= 19'), 'lower', ['survey!F2']],
    [form, expected.missingBound, []],
  ]) {
    const result = await verifyRule(buildModel(candidate), rule);
    assert.partialDeepStrictEqual(result, {
      verdict: expected.verdict,
      reason: expected.reason,
      fields: [expected.field],
      sources,
    });
    const diagnosis = [{ field: expected.field, missingBound }];
    assert.deepEqual(result.missingBounds, diagnosis);
    assert.deepEqual(JSON.parse(renderReport(result, 'json')).missingBounds, diagnosis);
    assert.match(renderReport(result, 'html'), new RegExp(`&quot;missingBound&quot;: &quot;${missingBound}&quot;`, 'u'));
  }

  const bounded = await verifyRule(buildModel(integerBoundsForm('. >= 17 and . <= 19')), rule);
  assert.partialDeepStrictEqual(bounded, { verdict: 'Verified', complete: true, match: { age: 18 } });
  assert.ok(!Object.hasOwn(bounded, 'missingBounds'));
  assert.doesNotMatch(renderReport(bounded, 'html'), /missingBounds/u);

  const exhausted = await verifyRule(buildModel(form), rule, { maxNodes: 0 });
  assert.equal(exhausted.reason, coverage.exhausted);
  assert.ok(!Object.hasOwn(exhausted, 'missingBounds'));
});
