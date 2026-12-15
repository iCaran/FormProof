import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { enumerate, generate, mutations, shrink } from '../../packages/kernel/src/index.mjs';
import { sampleSize } from '../fixtures/mutation-sample.mjs';

const comparison = (field, operator, value) => ({ kind: 'compare', field, operator, value });
const rule = { conditions: [comparison('age', '>=', 18)], target: 'followup', visible: true };
const age = { kind: 'integer', name: 'age', required: true, bounds: [17, 19] };
const followup = { kind: 'choice', name: 'followup', required: false, codes: ['yes', 'no'] };

test('enumerates legal scholarship applicants independently', () => {
  for (const operator of ['>', '>=']) {
    const form = [age, { ...followup, relevant: comparison('age', operator, 18) }];
    const result = enumerate(form, rule);
    const firstVisible = operator === '>' ? 19 : 18;
    const legal = Array.from({ length: 3 }, (_, i) => ({ age: 17 + i })).flatMap(answers => {
      const visible = answers.age >= firstVisible;
      return [{ answers, visible }, ...(visible ? followup.codes.map(followup => ({
        answers: { ...answers, followup }, visible,
      })) : [])];
    });
    const matching = legal.filter(entry => entry.answers.age >= 18);
    assert.deepEqual(result, { legal, matching, violating: matching.filter(entry => !entry.visible) });
    const seats = { ...age, name: 'seats', bounds: [0, 1], constraint: comparison('seats', '<', 0) };
    assert.ok(enumerate([...form, seats], rule).legal.length === 0);
  }
});

test('mutation changes one predicate node and shrinking preserves the disagreement', async () => {
  const left = comparison('age', '>=', 17), right = comparison('age', '<=', 19);
  const gate = { kind: 'and', left, right };
  const has = predicate => [...mutations(gate)].some(candidate => JSON.stringify(candidate) === JSON.stringify(predicate));
  assert.ok(has({ ...gate, kind: 'or' }) && has(left) && has(right) && has({ kind: 'not', operand: gate }));
  assert.ok(has({ ...gate, left: { ...left, operator: '>' } }) && has({ ...gate, right: { ...right, operator: '<' } }));
  for (const delta of [-1, 1]) assert.ok(has({ ...gate, left: { ...left, value: left.value + delta } }));
  const input = { form: [age, { ...followup, name: 'extra' }, { ...followup, relevant: gate }], rule };
  const fails = candidate => enumerate(candidate.form, candidate.rule).matching.length > 0;
  const reduced = await shrink(input, fails);
  assert.ok(fails(reduced) && reduced.form.length < input.form.length);
  assert.ok(reduced.form.find(row => row.name === rule.target).relevant === undefined);
  assert.ok(Math.abs(reduced.rule.conditions[0].value) < Math.abs(rule.conditions[0].value));
  assert.deepEqual(await shrink(reduced, fails), reduced);
});

function predicateSize(tree) {
  return tree ? 1 + predicateSize(tree.left) + predicateSize(tree.right) + predicateSize(tree.operand) : 0;
}

test('shrinking preserves form and rule size bounds for each reduction', async () => {
  assert.notDeepEqual(generate(716807), generate(716808));
  await fc.assert(fc.asyncProperty(fc.integer({ min: 0, max: 0xffffffff }), async seed => {
    const input = generate(seed);
    assert.deepEqual(generate(seed), input);
    let previous = input;
    const reduced = await shrink(input, candidate => {
      assert.ok(candidate.form.length <= previous.form.length);
      assert.ok(candidate.rule.conditions.length <= previous.rule.conditions.length);
      for (const row of candidate.form) {
        const original = previous.form.find(({ name }) => name === row.name);
        assert.equal(row.kind, original?.kind);
        assert.ok(predicateSize(row.relevant) <= predicateSize(original.relevant));
        assert.ok(predicateSize(row.constraint) <= predicateSize(original.constraint));
        if (row.kind === 'integer') {
          assert.ok(row.bounds[0] >= original.bounds[0] && row.bounds[1] <= original.bounds[1]);
        }
      }
      previous = candidate;
      return true;
    });
    assert.deepEqual(reduced, previous);
  }), { seed: 716808, numRuns: sampleSize(200) });
});
