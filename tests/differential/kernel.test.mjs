import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { runCampaign } from '../../packages/kernel/src/index.mjs';

test('kernel oracle agrees with the verifier on 2,000 seeded forms', async context => {
  const settings = { start: 716807, count: 2000 };
  const started = performance.now();
  const result = await runCampaign(settings.start, settings.count);
  assert.ok(!result.failure, result.failure?.path);
  assert.equal(result.checked, settings.count);
  context.diagnostic(`${result.checked} forms in ${Math.round(performance.now() - started)} ms`);
});
