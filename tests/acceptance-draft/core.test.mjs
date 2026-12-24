import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import {
  age, coverage, defectFixtures, followup, row, scholarship, scholarshipExpectations, scholarshipRule, verdicts, workbook,
} from './fixtures.mjs';
import { missingIntegerBounds } from './integer-bounds.mjs';

const adapterPath = process.env.FORMPROOF_ACCEPTANCE_ADAPTER;
assert.ok(adapterPath, 'P4 needs a test adapter bound to the declarations in packages/core/src/api.d.ts');
const { check, replay } = await import(pathToFileURL(resolve(adapterPath)).href);

const corrected = '${age} >= 18';
const onBirthday = { ...scholarshipRule, operator: '=' };

function assertVerified(result, rule) {
  assert.equal(result.verdict, verdicts.verified);
  assert.equal(result.complete, coverage.complete, 'coverage must be complete');
  assert.ok(result.match && Object.hasOwn(result.match, rule.field), 'positive reachability requires a matching answer');
}

// Each fixture carries its own one-line protection comment beside the workbook and expected verdict.
for (const { name, form, rule, expected } of [...defectFixtures, missingIntegerBounds]) {
  test(name, async () => {
    const result = await check(form, rule);
    assert.equal(result.verdict, expected.verdict);
    if (expected.reason) assert.equal(result.reason, expected.reason);
    if (expected.source) assert.ok(result.sources.includes(expected.source), `expected ${expected.source}`);
    if (expected.field) assert.equal(result.field, expected.field);
    if (expected.missingBound) assert.equal(result.missingBound, expected.missingBound);
    if (expected.answers) {
      assert.partialDeepStrictEqual(result.counterexample.answers, expected.answers);
      assert.equal(result.counterexample.expectedVisible, rule.visible);
      assert.equal(result.counterexample.observedVisible, !rule.visible);
    }
  });
}

// Protects integer comparison semantics at equality, including multi-character operators (S07).
test('integer comparisons settle correctly at age 18', async () => {
  for (const [operator, visible] of [['=', true], ['!=', false], ['<', false], ['<=', true], ['>', false], ['>=', true]]) {
    const rule = { ...onBirthday, visible };
    const result = await check(scholarship(`\${age} ${operator} 18`), rule);
    assertVerified(result, rule);
    assert.equal(result.match.age, rule.value);
  }
});

// Protects precedence, grouping, Boolean negation and token whitespace in the workbook grammar.
test('and binds before or and parentheses can change the result', async () => {
  const rule = { ...onBirthday, value: 17 };
  const defaultGrouping = '${age} = 17\tor ${age} = 18\r\nand ${age} = 19';
  const explicitGrouping = '(${age} = 17 or ${age} = 18) and ${age} = 19';
  assertVerified(await check(scholarship(defaultGrouping), rule), rule);
  assertVerified(await check(scholarship(explicitGrouping), { ...rule, visible: false }), rule);
  assertVerified(await check(scholarship(`not(${explicitGrouping})`), rule), rule);
});

// Protects signed integer literals and self-reference in an answered question's own constraint.
test('a named self-reference admits the matching negative integer', async () => {
  const rule = { ...onBirthday, value: -2 };
  const result = await check(scholarship('${age} = -2', '${age} >= -2 and ${age} <= 0'), rule);
  assertVerified(result, rule);
  assert.equal(result.match.age, rule.value);
});

// Protects against coercion of numeric spellings outside the FP-1 grammar.
test('noncanonical, oversized and quoted integer constants are Unsupported', async () => {
  for (const literal of ['+2', '02', '-0', '1e2', '18.0', '1000000000', "'18'"]) {
    const result = await check(scholarship(`\${age} = ${literal}`), scholarshipRule);
    assert.equal(result.verdict, verdicts.unsupported, literal);
    assert.ok(result.sources.includes('survey!D3'), literal);
  }
});

// Protects both select operators with quoted codes and required flag normalization.
test('an offered select code compares exactly in workbook relevance', async () => {
  const route = row('select_one routes', 'route', { required: ' YES ' });
  const rule = { ...onBirthday, field: 'route', value: 'local' };
  assertVerified(await check(workbook(route, followup("${route} = 'local'")), rule), rule);
  assertVerified(await check(workbook(route, followup('${route} != "remote"')), rule), rule);
  assertVerified(await check(workbook(route, followup("${route} = 'legacy'")), { ...rule, visible: false }), rule);
});

// Protects effective relevance across two groups and the child's own condition (S03).
test('nested groups and their child settle independently at ages 17, 18 and 19', async () => {
  const form = workbook(age(), row('begin group', 'outer', { relevant: corrected }), row('begin group', 'inner'),
    followup('${age} > 18'), row('end group'), row('end group'));
  for (const [answer, outer, inner, child] of [[17, false, false, false], [18, true, true, false], [19, true, true, true]]) {
    for (const [target, visible] of [['outer', outer], ['inner', inner], ['followup', child]]) {
      const rule = { ...onBirthday, value: answer, target, visible };
      assertVerified(await check(form, rule), rule);
    }
  }
});

// Protects the optional integer's Empty branch from validation as though it contained zero (S01, S06).
test('blank optional age passes its own constraint and supplied zero fails', async () => {
  const form = workbook(age(undefined, 'no'), row('select_one routes', 'route', { required: 'yes' }), followup(''));
  const rule = { ...onBirthday, field: 'route', value: 'remote' };
  for (const [answers, legal] of [[{}, true], [{ age: 0 }, false], [{ age: 17 }, true]]) {
    assert.equal((await replay(form, rule, { ...answers, route: 'remote' })).legal, legal);
  }
});

// Protects type, case-sensitive code, visible required and dot-constraint checks on full applicants (S02, S04–S07).
test('full replay validates exact integers, local codes and visible required answers', async () => {
  const form = workbook(age(), followup('${age} > 18', {
    required: 'true', constraint: "not(. = 'no') and (. = 'yes' or . = 'no')",
  }));
  for (const [answers, legal] of [
    [{ age: 18 }, true], [{ age: 18, followup: 'yes' }, false], [{ age: 18.5 }, false],
    [{ age: 19 }, false], [{ age: 19, followup: 'no' }, false], [{ age: 19, followup: 'yes' }, true],
    [{ age: 19, followup: 'Yes' }, false], [{ age: 19, followup: 'yes no' }, false],
  ]) {
    assert.equal((await replay(form, scholarshipRule, answers)).legal, legal, JSON.stringify(answers));
  }
});

// Protects optional literal flags and the visible Empty branch under a constraint (S05, S06, S12).
test('blank, NO and false allow the only legal completion with Empty follow-up', async () => {
  for (const required of ['', ' NO ', 'false', ' YES ', 'true']) {
    const form = workbook(age(), followup(corrected, { required, constraint: ". != 'yes' and . != 'no'" }));
    const result = await check(form, scholarshipRule);
    if (required === ' YES ' || required === 'true') {
      assert.equal(result.verdict, verdicts.inconclusive);
      assert.equal(result.reason, coverage.noMatch);
    } else {
      assertVerified(result, scholarshipRule);
    }
  }
});

// Protects implication matching from treating a visible unanswered antecedent as unequal (S09).
test('a visible Empty antecedent does not match an inequality policy', async () => {
  const form = workbook(age(), row('select_one routes', 'route', { constraint: '${age} = 19' }), followup('${age} < 19'));
  const rule = { ...scholarshipRule, field: 'route', operator: '!=', value: 'local', visible: false };
  const result = await check(form, rule);
  assertVerified(result, rule);
  assert.partialDeepStrictEqual(result.match, { route: 'remote' });
});

// Protects implication matching when an antecedent is hidden by an enclosing group (S09).
test('an inactive antecedent does not match an inequality policy', async () => {
  const form = workbook(age(), row('begin group', 'route_group', { relevant: '${age} = 19' }),
    row('select_one routes', 'route', { required: 'yes' }), row('end group'), followup('${age} < 19'));
  const rule = { ...scholarshipRule, field: 'route', operator: '!=', value: 'local', visible: false };
  const result = await check(form, rule);
  assertVerified(result, rule);
  assert.partialDeepStrictEqual(result.match, { route: 'remote' });
});

// Protects directional reasoning and a legal extension through unrelated unbounded or opaque fields (S09, S11).
test('independent fields with legal completions preserve a visible-only rule', async () => {
  const form = workbook(age(), followup(''), row('integer', 'serial', { required: 'yes' }), row('text', 'note'));
  const result = await check(form, scholarshipRule);
  assertVerified(result, scholarshipRule);
  assert.ok([18, 19].includes(result.match.age));
  assert.ok((await replay(form, scholarshipRule, result.match)).legal, 'the reported match must have a full legal extension');
});

// Protects Verified from a deterministic search stop before coverage completes (S15).
test('exhausting the work budget yields Inconclusive for a rule that can be Verified', async () => {
  const form = scholarship(corrected);
  assertVerified(await check(form, scholarshipRule, { maxNodes: 1_000 }), scholarshipRule);
  const exhausted = await check(form, scholarshipRule, { maxNodes: 0 });
  assert.equal(exhausted.verdict, verdicts.inconclusive);
  assert.equal(exhausted.reason, coverage.exhausted);
  assert.deepEqual(await check(form, scholarshipRule, { maxNodes: 0 }), exhausted);
});

// Protects the support boundary even when no search work is available (S10, S15).
test('an unsupported relevant comparison cannot be verified under a zero-work budget', async () => {
  const result = await check(scholarship('${age} = "18"'), scholarshipRule, { maxNodes: 0 });
  assert.equal(result.verdict, verdicts.unsupported);
  assert.ok(result.sources.includes('survey!D3'));
});

// Protects reproducible verdicts and applicant evidence when more than one witness is possible.
test('a fixed budget produces the same confirmed witness on fresh runs', async () => {
  const rule = { ...scholarshipRule, value: 17 };
  const first = await check(scholarship('${age} = 19'), rule, { maxNodes: 1_000 });
  assert.equal(first.verdict, verdicts.counterexample);
  assert.ok([17, 18].includes(first.counterexample.answers.age));
  for (let run = 0; run < 3; run++) {
    assert.deepEqual(await check(scholarship('${age} = 19'), rule, { maxNodes: 1_000 }), first);
  }
});

// Protects the original scholarship diagnosis, independent replay, partial repair and complete repair (S16, S18).
test('scholarship revisions replay old applicants and check the whole policy afresh', async () => {
  const original = scholarship();
  const partial = scholarship('${age} = 18');
  const repaired = scholarship(corrected);
  const before = await check(original, scholarshipRule);
  assert.equal(before.verdict, scholarshipExpectations.original.verdict);
  assert.ok(before.sources.includes(scholarshipExpectations.original.source));
  assert.equal(before.counterexample.expression, original.survey[2][3]);
  assert.equal(before.counterexample.engineVersion, scholarshipExpectations.engineVersion);
  assert.match(before.fingerprint, /\S/);
  const originalApplicant = before.counterexample.answers;
  assert.deepEqual(originalApplicant, scholarshipExpectations.original.answers);
  assert.partialDeepStrictEqual(await replay(original, scholarshipRule, originalApplicant),
    { legal: true, matches: true, visible: false, answers: originalApplicant, fingerprint: before.fingerprint });
  assert.partialDeepStrictEqual(await replay(partial, scholarshipRule, originalApplicant),
    { legal: true, matches: true, visible: true });

  const afterPartial = await check(partial, scholarshipRule);
  assert.equal(afterPartial.verdict, scholarshipExpectations.partial.verdict);
  assert.deepEqual(afterPartial.counterexample.answers, scholarshipExpectations.partial.answers);
  assert.match(afterPartial.fingerprint, /\S/);
  assert.notEqual(afterPartial.fingerprint, before.fingerprint);
  for (const answers of [originalApplicant, afterPartial.counterexample.answers]) {
    assert.partialDeepStrictEqual(await replay(repaired, scholarshipRule, answers),
      { legal: true, matches: true, visible: true });
  }
  const afterRepair = await check(repaired, scholarshipRule);
  assertVerified(afterRepair, scholarshipRule);
  assert.match(afterRepair.fingerprint, /\S/);
  assert.notEqual(afterRepair.fingerprint, before.fingerprint);
  assert.notEqual(afterRepair.fingerprint, afterPartial.fingerprint);

  const unbounded = scholarship(corrected, '. >= 17');
  assert.partialDeepStrictEqual(await replay(unbounded, scholarshipRule, originalApplicant),
    { legal: true, matches: true, visible: true });
  assert.equal((await check(unbounded, scholarshipRule)).verdict, verdicts.inconclusive);
  const capped = scholarship(corrected, '. >= 15 and . <= 17');
  assert.ok(!(await replay(capped, scholarshipRule, originalApplicant)).legal, 'age 18 exceeds the revised cap');
});

const replayAgreement = { legal: true, matches: true, visible: false, answers: { age: 18 } };
const replayFailures = [
  // Protects against reporting an applicant the independent engine rejects (S17).
  ['rejected applicant', 'replay_rejected', async () => ({ legal: false })],
  // Protects against accepting a different stored answer during replay (S17).
  ['changed answer', 'replay_disagreement', async () => ({ ...replayAgreement, answers: { age: 19 } })],
  // Protects against reporting a replay that no longer matches the confirmed antecedent (S17).
  ['nonmatching applicant', 'replay_disagreement', async () => ({ ...replayAgreement, matches: false })],
  // Protects against reporting a failure the independent runtime does not observe (S17).
  ['visible target', 'replay_disagreement', async () => ({ ...replayAgreement, visible: true })],
  // Protects against treating an expired replay deadline as a confirmed failure (S17).
  ['expired deadline', 'replay_timeout', async () => { throw new DOMException('Replay deadline expired', 'TimeoutError'); }],
  // Protects against reporting a candidate when the replay engine throws (S17).
  ['engine error', 'replay_error', async () => { throw new Error('Replay engine fault'); }],
];

for (const [name, reason, respond] of replayFailures) {
  test(`independent replay reports ${name}`, async () => {
    const runtime = test.mock.fn(respond);
    const result = await check(scholarship(), scholarshipRule, { replay: runtime });
    assert.ok(runtime.mock.callCount() > 0, 'the candidate must reach the independent runtime');
    assert.equal(result.verdict, verdicts.inconclusive);
    assert.equal(result.reason, reason);
    assert.ok(!result.counterexample, 'the unconfirmed candidate must stay internal');
  });
}
