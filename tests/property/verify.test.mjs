import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { buildModel, verifyRule } from '../../packages/core/src/index.mjs';
import { generate, toWorkbook } from '../../packages/kernel/src/index.mjs';
import { coverage, followup, row, scholarship, scholarshipRule, verdicts, workbook } from '../acceptance-draft/fixtures.mjs';
import { sampleSize } from '../fixtures/mutation-sample.mjs';

const small = fc.integer({ min: -2, max: 2 });
const cases = fc.tuple(small, small, small, small, small, fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean());

test('Verifier and an exhaustive oracle agree on seeded forms', async () => {
  await fc.assert(fc.asyncProperty(cases, async ([lower, upper, threshold, gate, limit,
    always, required, disconnected, visible]) => {
    const model = buildModel(workbook(
      row('integer', 'age', { required: 'yes', constraint: `. >= ${lower} and . <= ${upper}` }),
      row('integer', 'seat', { required: 'yes', constraint: disconnected ? `. = ${limit} and . >= 0`
        : `. = 0 and \${age} <= ${limit}` }),
      row('begin group', 'section', { relevant: always ? '' : `\${age} >= ${gate}` }),
      followup('', { required: required ? 'yes' : 'no', constraint: ". = 'yes'" }), row('end group')));
    const rule = { ...scholarshipRule, value: threshold, visible };
    const legal = [];
    for (let age = lower; age <= upper; age++) for (let seat = -2; seat <= 2; seat++) {
      for (const choice of [undefined, 'yes', 'no']) {
        const shown = always || age >= gate;
        const seatAllowed = disconnected ? seat === limit && seat >= 0 : seat === 0 && age <= limit;
        const choiceAllowed = !shown ? choice === undefined : choice === 'yes' || (!required && choice === undefined);
        if (seatAllowed && choiceAllowed) legal.push({ answers: { age, seat, ...(choice && { followup: choice }) },
          matches: age >= threshold, visible: shown, legal: true, engineVersion: 'test-oracle' });
      }
    }
    const readback = (answers) => legal.find((entry) =>
      Object.keys(entry.answers).length === Object.keys(answers).length &&
      Object.entries(entry.answers).every(([name, value]) => answers[name] === value));
    const replay = async (answers) => readback(answers);
    const matching = legal.filter((entry) => entry.matches);
    const expected = matching.some((entry) => entry.visible !== rule.visible) ? verdicts.counterexample
      : matching.length ? verdicts.verified : verdicts.inconclusive;
    const result = await verifyRule(model, rule, { replay });
    assert.equal(result.verdict, expected);
    if (result.verdict === verdicts.counterexample) assert.ok(readback(result.counterexample.answers)?.matches);
    if (result.verdict === verdicts.verified) assert.ok(readback(result.match)?.matches && result.complete);
    if (result.verdict === verdicts.inconclusive) assert.equal(result.reason, coverage.noMatch);
  }), { seed: 716804, numRuns: sampleSize(1000) });
});

test('Verified requires completed work and supported rule dependencies', async () => {
  await fc.assert(fc.asyncProperty(fc.nat(20), fc.nat(100), async (offset, cut) => {
    const model = buildModel(scholarship(`\${age} >= ${18 - offset}`));
    const full = await verifyRule(model, scholarshipRule);
    assert.equal(full.verdict, verdicts.verified);
    const limited = await verifyRule(model, scholarshipRule, { maxNodes: cut % full.visited });
    assert.equal(limited.verdict, verdicts.inconclusive);
    assert.equal(limited.reason, coverage.exhausted);
    let ticks = 0;
    const timed = await verifyRule(model, scholarshipRule, { maxTimeMs: cut % full.visited, now: () => ticks++ });
    assert.equal(timed.verdict, verdicts.inconclusive);
    assert.equal(timed.reason, coverage.exhausted);
    const unsupported = await verifyRule(buildModel(scholarship(`contains(1, ${offset})`)), scholarshipRule, { maxNodes: cut });
    assert.equal(unsupported.verdict, verdicts.unsupported);
    assert.ok(unsupported.issues.some(({ feature, source }) => feature.includes('contains') && source.endsWith('D3')));
  }), { seed: 716805, numRuns: sampleSize(100) });
});

test('the verifier returns the same verdict, work count and evidence on fresh models', async () => {
  await fc.assert(fc.asyncProperty(fc.integer({ min: 0, max: 0xffffffff }), fc.nat(32), async (seed, maxNodes) => {
    const { workbook, policy } = toWorkbook(generate(seed));
    for (const limits of [{}, { maxNodes }]) {
      const freshRun = () => verifyRule(buildModel(structuredClone(workbook)), policy, limits);
      assert.deepEqual(await freshRun(), await freshRun());
    }
  }), { seed: 716809, numRuns: sampleSize(200) });
});
