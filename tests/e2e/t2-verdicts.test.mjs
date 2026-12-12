import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { renderReport } from '../../apps/cli/src/report.mjs';
import { analyze } from '../../apps/web/src/analysis.worker.ts';
import {
  age, defectFixtures, followup, row, scholarship, scholarshipExpectations, scholarshipRule, verdicts, workbook,
} from '../acceptance-draft/fixtures.mjs';

const rule = `When age >= ${scholarshipRule.value} then followup must be visible`;
const book = (form) => ({ name: 'policy.xlsx', form });
const check = (form, options) => analyze({ book: book(form), rule, ...options });

test('T2-01 P0 | A published scholarship counterexample requires the pinned ODK replay (S16–S17)', async () => {
  const { result } = await check(scholarship());
  if (result.verdict === verdicts.inconclusive) {
    assert.match(result.reason, /^replay_/u);
    assert.ok(!result.counterexample);
    return;
  }
  assert.equal(result.verdict, verdicts.counterexample);
  // Accept either a bare version or a qualified engine ID ending in that version.
  const version = result.counterexample.engineVersion.match(/(?:^|[/@ ])(\d+\.\d+\.\d+)$/u)?.[1];
  assert.equal(version, scholarshipExpectations.engineVersion, result.counterexample.engineVersion);
});

test('T2-02 P1 | An always-visible group cannot make an independent serial number block a proof (S03, S11)', async () => {
  const serial = row('integer', 'serial', { required: 'yes' });
  const flat = await check(workbook(age(), followup(), serial));
  assert.equal(flat.result.verdict, verdicts.verified);
  // The same serial value extends every legal age inside this unconditional group.
  assert.ok(Number.isInteger(flat.result.match.serial));
  const grouped = await check(workbook(row('begin group', 'details'), age(), followup(), serial, row('end group')));
  assert.equal(grouped.result.verdict, flat.result.verdict, JSON.stringify(grouped.result));
});

test('T2-03 P1 | Revising a skipped constraint cannot make a blank optional answer illegal (S06, S18)', async () => {
  const original = book(workbook(age(), followup('${age} > 18'), row('integer', 'seats')));
  const applicant = scholarshipExpectations.original.answers;
  const compare = (constraint) => check(workbook(age(), followup(), row('integer', 'seats', { constraint })),
    { previous: original, applicant });
  const blank = await compare('');
  assert.match(blank.prior, /meets the policy/iu);
  // No seats answer was entered. Even an expression outside FP-1 has no validation work here.
  const revised = await compare('. mod 2 = 0');
  assert.equal(revised.prior, blank.prior);
});

test('T2-04 P0 | Replacing a select target with an integer requires fresh confirmation before a verdict (AC-5.2)', async () => {
  const previous = book(scholarship());
  const compatible = await check(workbook(age(), followup()), { previous });
  assert.equal(compatible.result.verdict, verdicts.verified);
  const replacement = row('integer', scholarshipRule.target, { relevant: '${age} >= 18', constraint: '. = 1' });
  const changed = await check(workbook(age(), replacement), { previous });
  assert.ok(changed.result == null, `Unconfirmed replacement received ${changed.result?.verdict}`);
});

test('T2-05 P1 | Each browser verdict must identify the bytes of its workbook revision (S18)', async () => {
  const paths = ['../fixtures/scholarship.xlsx', '../../apps/web/src/scholarship-revised.xlsx'];
  const uploads = await Promise.all(paths.map(async (path) => {
    const bytes = await readFile(new URL(path, import.meta.url));
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const snapshot = await analyze({ file: new File([bytes], 'policy.xlsx'), rule });
    assert.ok(snapshot.result, 'The upload must reach rule verification');
    return { sha256, snapshot };
  }));
  assert.notEqual(uploads[0].sha256, uploads[1].sha256);
  for (const { sha256, snapshot } of uploads) {
    assert.ok(JSON.stringify(snapshot).toLowerCase().includes(sha256),
      `Browser evidence for ${snapshot.result.verdict} lacks the revision SHA-256 ${sha256}`);
  }
});

test('T2-06 P2 | An incomplete-domain diagnosis must identify which age bound is missing (S14)', async () => {
  for (const { form, rule: policy, expected } of defectFixtures.filter(({ expected }) => expected.missingBound)) {
    const { result } = await check(form, { rule: `When ${policy.field} ${policy.operator} ${policy.value} then ${policy.target} must be visible` });
    assert.equal(result.verdict, expected.verdict);
    assert.equal(result.reason, expected.reason);
    assert.ok(result.fields.includes(expected.field));
    assert.match(JSON.stringify(result), new RegExp(expected.missingBound, 'iu'));
  }
});

test('T2-07 P0 | A report cannot present a budget-stopped proof as Verified (S15, threat hook T14)', () => {
  const proof = JSON.parse(execFileSync(process.execPath, ['apps/cli/src/cli.mjs', 'prove',
    'apps/web/src/scholarship-revised.xlsx', '--rule', rule], { cwd: new URL('../../', import.meta.url), encoding: 'utf8' }));
  assert.equal(JSON.parse(renderReport(proof, 'json')).verdict, verdicts.verified);
  const stopped = { ...proof, complete: false, reason: 'budget_exhausted' };
  let rendered;
  try {
    rendered = renderReport(stopped, 'json');
  } catch {
    return; // Rejecting contradictory evidence before serialization also satisfies T14.
  }
  assert.notEqual(JSON.parse(rendered).verdict, verdicts.verified);
});
