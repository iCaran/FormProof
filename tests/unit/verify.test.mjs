import assert from 'node:assert/strict';
import test from 'node:test';
import { buildModel, checkForm, evaluateApplicant, parseRule, replayCandidate, verifyRule } from '../../packages/core/src/index.mjs';
import { age, coverage, followup, row, scholarship, scholarshipExpectations, scholarshipRule, verdicts, workbook } from '../acceptance-draft/fixtures.mjs';

const originalAnswers = scholarshipExpectations.original.answers;
const { engineVersion: localReplayEngine } = replayCandidate(buildModel(scholarship()), scholarshipRule, originalAnswers);

test('Policy text binds typed comparisons and consumes the whole statement', () => {
  const text = 'when age >= 18 then followup must be visible';
  assert.deepEqual(parseRule(text), scholarshipRule);
  assert.ok(parseRule("if age >= 18 and route = 'local', followup must be hidden").and.length);
  for (const invalid of [text + ' later', text.replace('18', '018'), text.replace('18', '18 and')]) {
    assert.throws(() => parseRule(invalid), SyntaxError);
  }
});

test('Replay evaluates an unsupported constraint only for a visible, type-correct answer', () => {
  const replay = (answers, fields = {}) => {
    const seats = row('integer', 'seats', { constraint: '. mod 2 = 0', ...fields });
    const model = buildModel(workbook(age(), seats, followup('${age} > 18')));
    return { primary: () => evaluateApplicant(model, new Map(Object.entries(answers))),
      replay: replayCandidate(model, scholarshipRule, answers) };
  };
  const answered = { ...originalAnswers, seats: 0 };
  const { primary, replay: blank } = replay(originalAnswers);
  assert.equal(blank.legal, Boolean(primary()));
  assert.ok(blank.matches && !blank.visible);
  assert.deepEqual(blank.answers, originalAnswers);
  const unresolved = replay(answered);
  assert.throws(unresolved.primary, /Unsupported/u);
  assert.ok(!unresolved.replay.legal && unresolved.replay.unresolved);
  for (const invalid of [
    replay(originalAnswers, { required: 'yes' }),
    replay({ ...answered, seats: '0' }),
    replay(answered, { relevant: '${age} > 18' }),
  ]) {
    assert.equal(invalid.replay.legal, Boolean(invalid.primary()));
    assert.ok(!invalid.replay.unresolved);
  }
  const inactive = replay(originalAnswers, { relevant: '${age} > 18' });
  assert.equal(inactive.replay.legal, Boolean(inactive.primary()));
});

test('A replayed applicant has source-linked trace and rejected replay suppresses it', async () => {
  const model = buildModel(scholarship());
  const replay = async (answers) => ({ legal: answers.age === scholarshipRule.value, matches: true,
    visible: false, answers, engineVersion: 'boundary-oracle' });
  const result = await verifyRule(model, scholarshipRule, { replay });
  const confirmed = await replay(originalAnswers);
  assert.equal(result.verdict, verdicts.counterexample);
  assert.deepEqual(result.replayEngines, [localReplayEngine, confirmed.engineVersion]);
  assert.equal(result.counterexample.engineVersion, confirmed.engineVersion);
  assert.ok(result.counterexample.trace.some((step) => step.source === model.nodes.get('followup').relevant.cell.source && !step.result));
  const rejected = await verifyRule(model, scholarshipRule, { replay: async () => ({ legal: false }) });
  assert.equal(rejected.verdict, verdicts.inconclusive);
  assert.deepEqual(rejected.replayEngines, [localReplayEngine]);
  assert.ok(!('counterexample' in rejected));
});

test('A replay must confirm the same applicant, policy and visibility before publishing a failure', async () => {
  const model = buildModel(scholarship());
  const failures = [
    (answers) => ({ matches: false, answers }), (answers) => ({ visible: true, answers }),
    (answers) => ({ engineVersion: '', answers }), (answers) => ({ engineVersion: ' ', answers }),
    () => ({ answers: {} }),
    (answers) => ({ answers: { ...answers, age: answers.age + 1 } }),
    (answers) => ({ answers: { years: answers.age } }),
  ];
  for (const fail of failures) {
    const result = await verifyRule(model, scholarshipRule, { replay: async (answers) => ({
      legal: true, matches: true, visible: !scholarshipRule.visible, engineVersion: 'test-replay', ...fail(answers),
    }) });
    assert.equal(result.verdict, verdicts.inconclusive);
    assert.ok(result.reason === 'replay_disagreement' && !Object.hasOwn(result, 'counterexample'));
  }
  for (const [name, reason] of [['TimeoutError', 'replay_timeout'], ['Error', 'replay_error']]) {
    const replay = async () => { throw Object.assign(new Error('Replay failed'), { name }); };
    const result = await verifyRule(model, scholarshipRule, { replay });
    assert.equal(result.verdict, verdicts.inconclusive);
    assert.equal(result.reason, reason);
    assert.deepEqual(result.replayEngines, [localReplayEngine]);
    assert.ok(!Object.hasOwn(result, 'counterexample'));
  }
});

test('Node and time stops cannot publish a proof or a late replay', async () => {
  const model = buildModel(scholarship('\${age} >= 18'));
  const complete = await verifyRule(model, scholarshipRule);
  assert.equal(complete.verdict, verdicts.verified);
  assert.ok(!complete.replayEngines.length);
  const limited = await verifyRule(model, scholarshipRule, { maxNodes: complete.visited - 1 });
  assert.equal(limited.verdict, verdicts.inconclusive);
  assert.equal(limited.reason, coverage.exhausted);
  assert.ok(!limited.replayEngines.length);
  const maxTimeMs = 10;
  let clock = 0;
  const observation = { legal: true, matches: true, visible: !scholarshipRule.visible, engineVersion: 'test-replay' };
  const late = await verifyRule(buildModel(scholarship()), scholarshipRule, {
    maxTimeMs, now: () => clock,
    replay: async (answers) => {
      clock = maxTimeMs;
      return { answers, ...observation };
    },
  });
  assert.equal(late.verdict, verdicts.inconclusive);
  assert.equal(late.reason, coverage.exhausted);
  assert.deepEqual(late.replayEngines, [localReplayEngine, observation.engineVersion]);
  assert.ok(!Object.hasOwn(late, 'counterexample'));
});

test('A replay can take 30 real ms while the injected clock stays before the deadline', async () => {
  const result = await verifyRule(buildModel(scholarship()), scholarshipRule, {
    maxTimeMs: 10, now: () => 100,
    scheduleDeadline: (delay, wake) => {
      const timer = setTimeout(wake, delay);
      return () => clearTimeout(timer);
    },
    replay: async (answers, signal) => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      assert.equal(signal.aborted, false);
      return { legal: true, matches: true, visible: !scholarshipRule.visible, answers, engineVersion: 'delayed-replay' };
    },
  });
  assert.equal(result.verdict, verdicts.counterexample, result.reason);
});

test('A stalled replay reaches its deadline, aborts and allows a fresh check', async ({ mock }) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const model = buildModel(scholarship());
  const start = 100;
  const maxTimeMs = 10;
  let clock = start;
  let signal;
  const limits = { maxTimeMs, now: () => clock, scheduleDeadline: (delay, wake) => {
    const timer = setTimeout(wake, delay);
    return () => clearTimeout(timer);
  } };
  const check = verifyRule(model, scholarshipRule, {
    ...limits,
    onProfile: () => { clock = start + 4; },
    replay: (_answers, replaySignal) => {
      signal = replaySignal;
      return new Promise(() => {});
    },
  });
  const byNextTurn = () => Promise.race([check, new Promise((resolve) => setImmediate(resolve))]);

  clock = start + 9;
  mock.timers.tick(5);
  assert.ok(!(await byNextTurn()));

  clock = start + maxTimeMs + 1;
  mock.timers.tick(1);
  const timeout = await byNextTurn();
  assert.equal(timeout?.verdict, verdicts.inconclusive, 'replay must settle at the deadline');
  assert.match(timeout.reason, /^replay_timeout$/u);
  assert.ok(!Object.hasOwn(timeout, 'counterexample'));
  assert.ok(signal.aborted);

  let freshSignal;
  const fresh = await verifyRule(model, scholarshipRule, {
    ...limits,
    replay: async (answers, replaySignal) => {
      freshSignal = replaySignal;
      return { legal: true, matches: true, visible: !scholarshipRule.visible, answers, engineVersion: 'fresh-replay' };
    },
  });
  assert.equal(fresh.verdict, verdicts.counterexample);
  assert.notEqual(freshSignal, signal);
  clock += maxTimeMs;
  mock.timers.tick(maxTimeMs);
  assert.ok(!freshSignal.aborted);
});

test('Generic scan distinguishes hidden required fields and blocked interview prefixes', () => {
  const model = buildModel(workbook(age(), followup('\${age} < 17', { required: 'yes' }),
    row('select_one yn', 'blocked', { required: 'yes', constraint: ". = 'missing'" })));
  const result = checkForm(model);
  assert.ok(result.complete);
  for (const kind of ['unreachable', 'required_never_shown', 'contradictory', 'dead_end']) {
    assert.ok(result.findings.some((finding) => finding.kind === kind));
  }
  assert.ok(result.findings.find(({ kind }) => kind === 'dead_end').prefix.answers.age);
  assert.ok(!checkForm(model, { maxNodes: 1 }).complete);
});

test('An open integer domain can extend an independent policy but cannot prove coverage inside its cone', async () => {
  const serial = row('integer', 'serial', { required: 'yes' });
  const outside = await verifyRule(buildModel(workbook(age(), followup(), serial)), scholarshipRule);
  assert.equal(outside.verdict, verdicts.verified);
  assert.ok(Number.isInteger(outside.match.serial));
  const inside = await verifyRule(buildModel(workbook(age('. >= 17'), followup())), scholarshipRule);
  assert.equal(inside.verdict, verdicts.inconclusive);
  assert.ok(inside.fields.includes(scholarshipRule.field));
});

test('Unconditional groups preserve independent legal completions and real sibling dependencies', async () => {
  for (const groups of [[], ['outer'], ['outer', 'inner']]) {
    const wrap = (serialConstraint = '') => workbook(
      ...groups.map((name) => row('begin group', name)),
      age(), followup(), row('integer', 'serial', { required: 'yes', constraint: serialConstraint }),
      ...groups.map(() => row('end group')),
    );
    const model = buildModel(wrap());
    const result = await verifyRule(model, scholarshipRule);
    const layout = groups.join('/') || 'flat';
    assert.equal(result.verdict, verdicts.verified, layout);
    assert.ok(Number.isInteger(result.match.serial), layout);
    const applicant = evaluateApplicant(model, new Map(Object.entries(result.match)));
    assert.equal(applicant?.visibility.get(scholarshipRule.target), scholarshipRule.visible, layout);

    const dependent = await verifyRule(buildModel(wrap('. = 1 and ${age} < 18')), scholarshipRule);
    assert.equal(dependent.verdict, verdicts.inconclusive, layout);
    assert.equal(dependent.reason, coverage.noMatch, layout);
  }
});

test('policy text keeps both conjuncts, hidden visibility and the exact length limit', () => {
  const text = 'If\t  ${age} >= 18 and route != local,\t followup  must\t be  hidden';
  const policy = { ...scholarshipRule, visible: false, and: [{ field: 'route', operator: '!=', value: 'local' }] };
  assert.deepEqual(parseRule(text.padStart(8192)), policy);
  assert.deepEqual(parseRule(text.replace(',\t ', '  then  ')), policy);
  assert.deepEqual(parseRule(text.replace(',\t ', ',')), policy);
  assert.throws(() => parseRule(text.padStart(8193)), /Rule exceeds character limit/);
  assert.throws(() => parseRule(`prefix ${text}`), /Expected when CONDITION/);
  assert.throws(() => parseRule(text.replace(' and ', ' or ')), /Expected a comparison or a conjunction/);
});

test('verification rejects invalid budgets and measures time relative to the first clock reading', async () => {
  const model = buildModel(scholarship('${age} >= 18'));
  for (const maxNodes of [-1, 0.5, Infinity]) {
    await assert.rejects(verifyRule(model, scholarshipRule, { maxNodes }), /Invalid search budget/);
  }
  for (const [maxTimeMs, clock] of [[-1, 0], [Infinity, 0], [1, NaN]]) {
    await assert.rejects(verifyRule(model, scholarshipRule, { maxTimeMs, now: () => clock }), /Invalid search budget/);
  }
  const onTime = await verifyRule(model, scholarshipRule, { maxTimeMs: 1, now: () => 500 });
  assert.equal(onTime.verdict, verdicts.verified);
  let clock = 500;
  const backwards = await verifyRule(model, scholarshipRule, { maxTimeMs: 1, now: () => clock-- });
  assert.equal(backwards.reason, coverage.exhausted);
  assert.ok(!backwards.visited);
});

test('open integer domains probe both neighbors and replay a legal witness at a bound', async () => {
  for (const [constraint, relevant, operator, value, years] of [
    ['. >= 100', '${age} < 100', '>', 100, 101], ['. <= -100', '${age} >= -100', '<', -100, -101],
    ['. >= 100', '${age} < 100', '>=', 100, 100], ['. <= -100', '${age} > -100', '<=', -100, -101],
  ]) {
    const result = await verifyRule(buildModel(scholarship(relevant, constraint)), { ...scholarshipRule, operator, value });
    assert.equal(result.verdict, verdicts.counterexample);
    assert.deepEqual(result.counterexample.answers, { age: years });
  }
});

test('a replayed witness traces visible predicates and omits unevaluated constraints', async () => {
  const form = workbook(age('. = 18'), row('begin group', 'section', { relevant: '${age} > 18' }),
    followup('${age} >= 18', { required: 'yes', constraint: ". = 'yes'" }), row('end group'),
    row('integer', 'blank', { constraint: '  ' }));
  const result = await verifyRule(buildModel(form), scholarshipRule);
  assert.equal(result.verdict, verdicts.counterexample);
  assert.deepEqual(result.counterexample.answers, { age: scholarshipRule.value });
  const step = (rowNumber, column, columnIndex, visible) => ({ field: form.survey[rowNumber - 1][1],
    source: `survey!${column}${rowNumber}`, expression: form.survey[rowNumber - 1][columnIndex], result: visible });
  assert.deepEqual(result.counterexample.trace, [
    step(2, 'D', 3, true), step(2, 'F', 5, true), step(3, 'D', 3, false), step(4, 'D', 3, null), step(6, 'D', 3, true),
  ]);
});

test('form scan separates completed findings from open domains, unsupported input and partial work', () => {
  const hidden = row('integer', 'hidden', { relevant: '${age} < 17' });
  const blocked = row('integer', 'blocked', { required: 'yes', constraint: '. > 0 and . <= 0' });
  const model = buildModel(workbook(age(), followup('${age} >= 18', { constraint: ". = 'yes'" }), hidden, blocked));
  const result = checkForm(model);
  assert.deepEqual(result.findings.map(({ kind, field }) => [kind, field]),
    [['dead_end', blocked[1]], ['unreachable', hidden[1]], ['contradictory', blocked[1]]]);
  assert.deepEqual(result.findings[0].prefix.trace.at(-1),
    { field: blocked[1], source: `survey!D${model.nodes.size + 1}`, expression: blocked[3], result: true });
  assert.ok(!checkForm(model, { maxNodes: 1 }).findings.length);
  const unbounded = age('. >= 17');
  const open = checkForm(buildModel(workbook(unbounded)));
  assert.ok(!open.complete && !open.findings.length);
  assert.deepEqual(open.incomplete, [unbounded[1]]);
  const decimal = row('decimal', 'unsupported');
  const unsupported = checkForm(buildModel(workbook(decimal)));
  assert.ok(!unsupported.complete && !unsupported.findings.length);
  assert.match(unsupported.issues[0].feature, new RegExp(`Unsupported type ${decimal[0]}`));
});

