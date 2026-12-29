import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { collect, inputs } from '../../bench/collect.mjs';
import { parseCsvResponse } from '../../bench/csv.mjs';
import { report } from '../../bench/report.mjs';
import { run, score } from '../../bench/run.mjs';

function directory(t) {
  const dir = mkdtempSync(join(tmpdir(), 'fp-study-failure-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const sheets = {
  'survey.csv': 'type,name,label,relevant,required,constraint\ninteger,age,"Age, in years",,yes,',
  'choices.csv': 'list_name,name,label',
  'settings.csv': 'form_title,form_id\nExample,example',
};

test('CSV validation handles quoted fields and rejects broken sheets', () => {
  const raw = JSON.stringify(sheets);
  assert.deepEqual(parseCsvResponse(raw), JSON.parse(raw));
  for (const invalid of [
    '{bad JSON', '{}', JSON.stringify({ ...sheets, 'choices.csv': 42 }),
    JSON.stringify({ ...sheets, 'survey.csv': sheets['survey.csv'] + ',"unterminated' }),
    JSON.stringify({ ...sheets, 'settings.csv': 'wrong,header\na,b' }),
    JSON.stringify({ ...sheets, 'choices.csv': 'list_name,name,label\na,b' }),
  ]) assert.throws(() => parseCsvResponse(invalid));
});

test('the scorer converts a valid CSV response', t => {
  const dir = directory(t);
  const raw = JSON.stringify(sheets);
  score(dir, raw, [], '', '');
  assert.ok(existsSync(join(dir, 'form.xlsx')));
  assert.equal(readFileSync(join(dir, 'survey.csv'), 'utf8'), JSON.parse(raw)['survey.csv']);
});

test('a failed collection retains raw output, counts once and never regenerates on resume', async t => {
  const dir = directory(t);
  const cli = join(dir, 'cli.mjs');
  writeFileSync(cli, 'fixture');
  const raw = JSON.stringify({ ...sheets, 'survey.csv': 'type,name,label,relevant,required,constraint\n"broken' });
  let calls = 0;
  const generate = (options, cell) => collect(options, cell, {
    spawnProcess: () => {
      calls++;
      return { status: 0, stdout: [
        { type: 'item.completed', item: { type: 'agent_message', text: raw } },
        { type: 'turn.completed', usage: {} },
      ].map(event => JSON.stringify(event)).join('\n') };
    },
    readUsage: async () => null,
  });
  const policies = [inputs()[0]];
  const first = await run(dir, policies, generate, 1, cli);
  const cell = join(dir, first[0].config, first[0].id);
  const failure = JSON.parse(readFileSync(join(cell, 'failure.json'), 'utf8'));
  assert.equal(failure.raw, raw);
  assert.ok(!existsSync(join(cell, 'response.json')));
  assert.throws(() => score(dir, raw, policies[0].rules, '', cli));
  const resumed = await run(dir, policies, () => { throw Error('Unexpected regeneration'); }, 1, cli);
  assert.deepEqual(resumed, first);
  assert.ok(calls === 1);
  assert.ok(first[0].failure && first[0].verdicts.length === 0);
  assert.ok(report(first).includes('Failed CSV validation'));
});
