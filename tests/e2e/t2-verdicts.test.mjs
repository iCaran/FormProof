import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { analyze } from '../../apps/web/src/analysis.worker.ts';
import { age, followup, row, scholarship, scholarshipExpectations, scholarshipRule, verdicts, workbook } from '../acceptance-draft/fixtures.mjs';
import { archive, inline, sheet } from '../fixtures/hostile-workbook.mjs';

const rule = `When age >= ${scholarshipRule.value} then followup must be visible`;
const book = (form) => ({ name: 'policy.xlsx', form });
const check = (form, options) => analyze({ book: book(form), rule, ...options });

test('T2-01 | Browser verdicts name the replay engine that ran (S16–S17)', async () => {
  const { result } = await check(scholarship());
  assert.equal(result.verdict, verdicts.counterexample);
  assert.deepEqual(result.counterexample.answers, scholarshipExpectations.original.answers);
  assert.equal(result.counterexample.expectedVisible, scholarshipRule.visible);
  assert.equal(result.counterexample.observedVisible, !scholarshipRule.visible);
  assert.match(result.counterexample.engineVersion, /^formproof-replay\/\d+$/u);
  assert.deepEqual(result.replayEngines, [result.counterexample.engineVersion]);
  assert.doesNotMatch(JSON.stringify(result), /odk/iu);

  const corrected = await check(workbook(age(), followup()));
  assert.equal(corrected.result.verdict, verdicts.verified);
  assert.ok(!corrected.result.replayEngines.length);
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

test('T2-03 | A supplied optional answer distinguishes unresolved replay from an illegal submission', async () => {
  const previous = book(workbook(age(), followup('${age} > 18'), row('integer', 'seats')));
  const applicant = { ...scholarshipExpectations.original.answers, seats: 2 };
  const compare = (constraint) => check(workbook(age(), followup(), row('integer', 'seats', { constraint })),
    { previous, applicant });
  const unresolved = await compare('. mod 2 = 0');
  const legal = await compare('. = 2');
  const illegal = await compare('. = 3');
  assert.match(unresolved.prior, /could not determine if the previous applicant is legal/iu);
  assert.match(legal.prior, /meets the policy/iu);
  assert.match(illegal.prior, /no longer legal/iu);
});

test('T2-04 P0 | Replacing a select target with an integer requires fresh confirmation before a verdict (AC-5.2)', async () => {
  const previous = book(scholarship());
  const compatible = await check(workbook(age(), followup()), { previous });
  assert.equal(compatible.result.verdict, verdicts.verified);
  const replacement = row('integer', scholarshipRule.target, { relevant: '${age} >= 18', constraint: '. = 1' });
  const changed = await check(workbook(age(), replacement), { previous });
  assert.ok(changed.result == null, `Unconfirmed replacement received ${changed.result?.verdict}`);
});

test('A removed policy condition prevents replay, verification and repair suggestions for the revision', async () => {
  const seats = row('integer', 'seats', { required: 'yes', constraint: '. = 1' });
  const confirmed = 'When age >= 18 and seats = 1 then followup must be visible';
  const previous = book(workbook(age(), seats, followup()));
  const current = await check(workbook(age(), followup()), {
    previous, rule: confirmed, applicant: { age: 18, seats: 1 }, suggest: true,
  });
  assert.ok(current.unconfirmedRule === confirmed && !current.rule);
  assert.ok(!current.result && !current.profiles);
  assert.ok(!current.prior && !current.repairs);
});

test('T2-05 P1 | Each browser verdict identifies the bytes of its workbook revision (S18)', async () => {
  const paths = ['../fixtures/scholarship.xlsx', '../../apps/web/src/scholarship-revised.xlsx'];
  const uploads = await Promise.all(paths.map(async (path) => {
    const bytes = await readFile(new URL(path, import.meta.url));
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const file = new File([bytes], 'policy.xlsx');
    const { book } = await analyze({ file });
    const snapshot = await analyze({ book, rule });
    return { sha256, filename: file.name, snapshot };
  }));
  const [original, corrected] = uploads;
  assert.notEqual(original.sha256, corrected.sha256);
  assert.equal(original.snapshot.result.verdict, verdicts.counterexample);
  assert.equal(corrected.snapshot.result.verdict, verdicts.verified);
  for (const { sha256, filename, snapshot } of uploads) {
    assert.equal(snapshot.book.name, filename);
    assert.equal(snapshot.result.workbookSha256, sha256);
  }

  const [header, applicantAge, target] = original.snapshot.book.form.survey;
  const rows = [header, applicantAge, row('text', 'notes'), target];
  const xml = sheet(rows.map((cells, index) => {
    const number = index + 1;
    const content = cells.map((cell, column) =>
      inline(`${String.fromCharCode(65 + column)}${number}`, cell.replaceAll('&', '&amp;').replaceAll('<', '&lt;')),
    ).join('');
    return `<row r="${number}">${content}</row>`;
  }).join(''));
  const bytes = await archive([['xl/worksheets/s1.xml', xml]]).arrayBuffer();
  const movedSha256 = createHash('sha256').update(new Uint8Array(bytes)).digest('hex');
  const moved = await analyze({ file: new File([bytes], 'policy.xlsx'), rule,
    previous: original.snapshot.book, applicant: original.snapshot.result.counterexample.answers });
  assert.notEqual(movedSha256, original.sha256);
  assert.equal(moved.fields.find(({ name }) => name === 'followup').source, `survey!A${rows.length}`);
  assert.equal(moved.result.verdict, verdicts.counterexample);
  assert.ok(moved.prior);
  assert.equal(moved.priorReplayEngine, original.snapshot.result.counterexample.engineVersion);
  assert.equal(moved.result.workbookSha256, movedSha256);
  assert.equal(moved.priorWorkbookSha256, movedSha256);
});
