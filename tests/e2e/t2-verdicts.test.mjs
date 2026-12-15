import assert from 'node:assert/strict';
import test from 'node:test';
import { analyze } from '../../apps/web/src/analysis.worker.ts';
import { age, followup, row, scholarship, scholarshipRule, verdicts, workbook } from '../acceptance-draft/fixtures.mjs';

const rule = `When age >= ${scholarshipRule.value} then followup must be visible`;
const book = (form) => ({ name: 'policy.xlsx', form });
const check = (form, options) => analyze({ book: book(form), rule, ...options });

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
