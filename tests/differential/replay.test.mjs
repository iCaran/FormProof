import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { test } from 'node:test';
import { inspect, isDeepStrictEqual } from 'node:util';
import fc from 'fast-check';
import { buildModel, evaluateApplicant, evaluateReplayApplicant, matchesRule, replayCandidate, verifyRule }
  from '../../packages/core/src/index.mjs';
import { verdicts } from '../acceptance-draft/fixtures.mjs';
import { mutationMode, sampleSize } from '../fixtures/mutation-sample.mjs';

const ageRow = ['integer', 'age', 'Age', '', 'yes', '. >= 17 and . <= 19'];
const followupRow = ['select_one yn', 'followup', 'Follow-up', '${age} > 18', 'yes', ". = 'yes'"];
const rule = { field: 'age', operator: '>=', value: 18, target: 'followup', visible: true };
const fixture = (...rows) => ({
  survey: [['type', 'name', 'label', 'relevant', 'required', 'constraint'], ...rows],
  choices: [['list_name', 'name', 'label'], ['yn', 'yes', 'Yes'], ['yn', 'no', 'No']],
});
const scholarship = fixture(ageRow, followupRow);
const showOuter = ['begin group', 'outer', 'Outer', '${age} >= 18'];
const showInner = ['begin group', 'inner', 'Inner'];
const end = ['end group'];
const nested = fixture(ageRow, showOuter, showInner, followupRow, end, end);
const optional = name => ['integer', name, name, '', 'no', '. >= 17 and . <= 19'];

function disagreements(cases) {
  const failures = [];
  for (const { form, input, policy = rule } of cases) {
    const model = buildModel(form);
    const supplied = new Map(Object.entries(input));
    let primary, replay, observation;
    try {
      primary = evaluateApplicant(model, supplied);
      replay = evaluateReplayApplicant(model, supplied);
      observation = replayCandidate(model, policy, input);
      const samePolicy = !primary || (observation.matches === matchesRule(primary, policy) &&
        observation.visible === primary.visibility.get(policy.target) && isDeepStrictEqual(observation.answers, input));
      if (!isDeepStrictEqual(primary, replay) || observation.legal !== Boolean(primary) || !samePolicy) {
        failures.push({ form, input, policy, primary, replay, observation });
      }
    } catch (error) {
      failures.push({ form, input, policy, primary, replay, observation, error });
    }
  }
  if (failures.length) {
    if (mutationMode) assert.fail(inspect(failures[0]));
    const dump = inspect(failures, { depth: null, maxArrayLength: null, maxStringLength: null });
    appendFileSync(new URL('../../evidence/failures.md', import.meta.url),
      `\n## B6 evaluator disagreements\n\n${dump.split('\n').map(line => `    ${line}`).join('\n')}\n`);
  }
  assert.ok(!failures.length, `${failures.length} disagreements recorded in evidence/failures.md`);
}

test('blank guards distinguish answered, visible blank and never-shown integer and select questions', async () => {
  const fields = ['amount', 'route'];
  const targets = fields.flatMap(field => ['blank', 'answered'].map((state, index) =>
    ['integer', field + '_' + state, state, '${' + field + '} ' + ['=', '!='][index] + " ''"]));
  const model = buildModel(fixture(
    ageRow, showOuter, ['integer', 'amount', 'Amount', '', 'no', ". >= 0 and . <= 2 and . != ''"],
    ['select_one yn', 'route', 'Route', '', 'no', ". != ''"], end, ...targets,
  ));
  const cases = [
    { input: { age: 18, amount: 0, route: 'yes' }, blank: false, answered: true },
    { input: { age: 18 }, blank: true, answered: false },
    { input: { age: 17 }, blank: false, answered: false },
  ];
  for (const { input, blank, answered } of cases) {
    const supplied = new Map(Object.entries(input));
    for (const evaluate of [evaluateApplicant, evaluateReplayApplicant]) {
      const applicant = evaluate(model, supplied);
      assert.ok(applicant, evaluate.name);
      for (const field of fields) {
        assert.equal(applicant.visibility.get(field + '_blank'), blank, field);
        assert.equal(applicant.visibility.get(field + '_answered'), answered, field);
      }
    }
  }
  const proof = await verifyRule(model, { ...rule, operator: '=', target: 'amount_blank' });
  assert.equal(proof.verdict, verdicts.counterexample);
  const { answers, observedVisible, expectedVisible } = proof.counterexample;
  assert.ok(Number.isInteger(answers.amount));
  assert.equal(observedVisible, !Object.hasOwn(answers, 'amount'));
  assert.equal(expectedVisible, rule.visible);
});

test('replay and primary agree on SEMANTICS.md form examples', () => {
  disagreements([
    ...[{}, { age: 16 }, { age: 18.5 }, { age: 17 }, { age: 18 }, { age: 19 },
      { age: 18, followup: 'yes' }, { age: 19, followup: 'yes' }, { age: 19, followup: 'no' },
      { age: 19, followup: 'Yes' }, { age: 19, followup: 'yes no' }, { age: 18, unknown: 1 }]
      .map(input => ({ form: scholarship, input })),
    ...[17, 18, 19].flatMap(age => ['outer', 'inner', 'followup'].map(target => ({
      form: nested, input: age === 19 ? { age, followup: 'yes' } : { age }, policy: { ...rule, target },
    }))),
    { form: nested, input: { age: 18, outer: 1 } },
    ...[{}, { age: 0 }, { age: 17 }].map(input => ({ form: fixture(optional('age')), input,
      policy: { ...rule, target: 'age' } })),
    { form: fixture(ageRow, followupRow, ['integer', 'seats', 'Seats', '', 'yes', '. > 0 and . <= 0']),
      input: { age: 18, seats: 1 } },
    { form: fixture(ageRow, followupRow, ['integer', 'seats', 'Seats', '', 'no', '. > 0 and . <= 0']),
      input: { age: 18 } },
    ...[{ age: 18, seats: 1 }, { age: 19, seats: 1, followup: 'yes' }].map(input => ({
      form: fixture(ageRow, followupRow, ['integer', 'seats', 'Seats', '', 'yes', '. > 0 and ${age} < 19']), input,
    })),
    ...[{}, { followup: 'yes' }, { followup: 'no' }].map(input => ({
      form: fixture(['select_one yn', 'followup', 'Follow-up']), input,
      policy: { ...rule, field: 'followup', operator: '!=', value: 'yes' },
    })),
  ]);
});

test('replay and primary agree on seeded applicants', () => {
  const generated = fc.sample(fc.record({
    age: fc.integer({ min: 16, max: 21 }), boundary: fc.integer({ min: 17, max: 20 }),
    operator: fc.constantFrom('=', '!=', '<', '<=', '>', '>='), grouped: fc.boolean(),
    required: fc.boolean(), ageAnswered: fc.boolean(), extraCondition: fc.boolean(),
    followup: fc.constantFrom(undefined, 'yes', 'no', 'Yes'),
    constraint: fc.constantFrom('', ". = 'yes'", "not(. = 'no') and (. = 'yes' or . = 'no')",
      ". != 'no' or ${age} = 19"),
  }), { seed: 63716, numRuns: sampleSize(2000) });

  disagreements(generated.map(sample => {
    const field = [...followupRow];
    field[3] = `\${age} ${sample.operator} ${sample.boundary}`;
    field[4] = sample.required ? 'yes' : 'no';
    field[5] = sample.constraint;
    const rows = sample.grouped ? [showOuter, showInner, field, end, end] : [field];
    const input = {};
    if (sample.ageAnswered) input.age = sample.age;
    if (sample.followup !== undefined) input.followup = sample.followup;
    const and = sample.extraCondition ? [{ field: 'age', operator: '!=', value: sample.boundary }] : [];
    return { form: fixture(ageRow, ...rows), input, policy: { ...rule, and } };
  }));
});

test('verification publishes a replayed witness and suppresses a replay rejection', async () => {
  const model = buildModel(scholarship);
  const accepted = await verifyRule(model, rule);
  assert.ok(accepted.verdict === 'Counterexample');
  const confirmed = replayCandidate(model, rule, accepted.counterexample.answers);
  assert.ok(confirmed.legal && confirmed.matches && confirmed.visible !== rule.visible);
  assert.equal(accepted.counterexample.engineVersion, confirmed.engineVersion);
  assert.deepEqual(accepted.replayEngines, [confirmed.engineVersion]);

  let attempted;
  const rejected = await verifyRule(model, rule, { replay: async input => {
    attempted = input;
    return replayCandidate(model, rule, { ...input, followup: 'yes' });
  } });
  assert.deepEqual(attempted, accepted.counterexample.answers);
  assert.ok(rejected.verdict === 'Inconclusive' && rejected.reason === 'replay_rejected');
  assert.deepEqual(rejected.replayEngines, [confirmed.engineVersion]);
  assert.ok(!Object.hasOwn(rejected, 'counterexample'));
});
