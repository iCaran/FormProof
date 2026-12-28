import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { inputs, promptFor, read, save } from '../../bench/collect.mjs';
import { run, unusedChoices } from '../../bench/run.mjs';
import { importWorkbook } from '../../apps/web/src/xlsx.ts';
import { verdicts } from '../acceptance-draft/fixtures.mjs';

test('only the public policy and CSV contract reach each generation session', () => {
  const policies = inputs();
  const hidden = policies.flatMap(p => p.rules);
  const numbered = policies.flatMap(p => read('bench/policies/' + p.id + '/policy.md').match(/^\d+\. /gmu));
  assert.equal(hidden.length, numbered.length);
  for (const { id, prompt, rules } of policies) {
    const policy = read('bench/policies/' + id + '/policy.md');
    assert.equal(prompt, policy + '\n' + read('bench/output-contract.md'));
    assert.equal(policy.match(/^\d+\. /gmu).length, rules.length);
    assert.throws(() => promptFor(policy, 'Read ../rules.txt', hidden), /Hidden rule/u);
    assert.throws(() => promptFor(policy + hidden[0].toUpperCase(), '', hidden), /Hidden rule/u);
  }
});

test('leading whitespace can detach a choice from its question', () => {
  const choices = [['list_name', 'name'], ['mode', 'home'], [' mode', 'other']];
  const notes = unusedChoices({ survey: [['type'], ['select_one mode']], choices });
  assert.equal(notes.length, choices.slice(1).filter(([name]) => name !== name.trim()).length);
  assert.match(notes[0], /choices!A3.*other.*" mode"/u);
});

test('three offline controls convert literally, score in order and resume without generation', async t => {
  const base = mkdtempSync(join(tmpdir(), 'fp-test-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const cli = join(base, 'cli.mjs');
  execFileSync(process.execPath, ['scripts/build-cli.mjs', cli]);
  const rule = 'when age >= 18 then followup must be visible';
  const label = '=1+2, <&> ' + t.name;
  const conditions = [['>= 18', age => age >= 18], ['> 18', age => age > 18], ['< 20', age => age < 20]];
  const controls = conditions.map(([condition], index) =>
    ({ prompt: condition, id: 'control' + index, rules: [rule, 'when age < 17 then followup must be hidden'] }));
  const generate = ({ prompt }, dir) => {
    const raw = JSON.stringify({
      'survey.csv': 'type,name,label,relevant,required,constraint\ninteger,age,"' + label + '",,yes,. >= 17 and . <= 19\n' +
        'select_one yn,followup,Follow up,${age} ' + prompt + ',,',
      'choices.csv': 'list_name,name,label\nyn,yes,Yes\nyn,no,No',
      'settings.csv': 'form_title,form_id\nControl,test',
    });
    save(join(dir, 'response.json'), { raw, ms: 0 });
    return { raw, ms: 0 };
  };
  const rows = await run(base, controls, generate, 3, cli);
  const ages = [17, 18, 19];
  const oracle = (matches, holds) => !ages.some(matches) ? verdicts.inconclusive :
    ages.filter(matches).every(holds) ? verdicts.verified : verdicts.counterexample;
  assert.deepEqual(rows.map(r => r.verdicts), conditions.map(([, visible]) => [
    oracle(age => age >= 18, visible), oracle(age => age < 17, age => !visible(age)),
  ]));
  const dir = join(base, 'luna-high', 'control0');
  const workbook = new File([readFileSync(join(dir, 'form.xlsx'))], 'form.xlsx');
  assert.equal((await importWorkbook(workbook)).survey[1][2], label);
  assert.deepEqual(await run(base, controls, assert.fail, 3, cli), rows);
  await run(base, controls, assert.fail, 1, cli);
  assert.deepEqual(JSON.parse(read(join(base, 'results.json'))), rows);
  save(join(dir, 'proof-1.json'), { verdict: 'Counterexample', workbook: { sha256: rows[0].sha }, ruleText: rule });
  await assert.rejects(run(base, controls, assert.fail, 3, cli), /Invalid proof evidence/u);
});
