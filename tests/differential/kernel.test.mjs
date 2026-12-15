import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { compare, generate, runCampaign } from '../../packages/kernel/src/index.mjs';
import { mutationMode, sampleSize } from '../fixtures/mutation-sample.mjs';

test('kernel oracle agrees with the verifier on seeded forms', async context => {
  const settings = { start: 716807, count: sampleSize(2000) };
  if (mutationMode) {
    // Fail on the first disagreement to avoid shrinking and writing an artifact per mutant.
    for (let seed = settings.start; seed < settings.start + settings.count; seed++) {
      const result = await compare(generate(seed));
      assert.ok(!result.mismatch, `Seed ${seed}: ${result.mismatch}`);
    }
    return;
  }
  const started = performance.now();
  const result = await runCampaign(settings.start, settings.count);
  assert.ok(!result.failure, result.failure?.path);
  assert.equal(result.checked, settings.count);
  context.diagnostic(`${result.checked} forms in ${Math.round(performance.now() - started)} ms`);
});
