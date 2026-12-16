import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { importWorkbook } from '../../apps/web/src/xlsx.ts';
import { analyze } from '../../apps/web/src/analysis.worker.ts';
import { renderReport } from '../../apps/cli/src/report.mjs';
import { respondentsCsv, verifyRule, buildModel } from '../../packages/core/src/index.mjs';
import { scholarship, scholarshipRule, verdicts } from '../acceptance-draft/fixtures.mjs';
import { archive, inline, relationship, rels, sheet, surveyHeaders } from '../fixtures/hostile-workbook.mjs';

test('upload and ZIP metadata bounds reject before reading or inflating hostile content', async () => {
  let reads = 0;
  await assert.rejects(importWorkbook({ size: 1024 * 1024 + 1, arrayBuffer() { reads++; } }), /exceeds 1 MB/u);
  assert.ok(!reads);
  for (const [file, reason] of [
    [archive([], [], { size: 1024 * 1024 + 1 }), /oversized/u],
    [archive([], Array.from({ length: 124 }, (_, i) => [`part${i}.xml`, '<x/>'])), /directory/u],
    [archive([], [['xl/worksheets/s1.xml', '<x/>']]), /duplicate/u],
    [archive([], [['../escape.xml', '<x/>']]), /Unsupported/u],
    [archive([], [], { size: 1 }), /expansion size/u],
    [archive([], [], { checksum: 0 }), /integrity/u],
  ]) await assert.rejects(importWorkbook(file), reason);
});

test('T04 | workbook and worksheet identities come from package relationships', async (t) => {
  const rootPart = '_rels/.rels', workbookPart = 'xl/_rels/workbook.xml.rels';
  const officeDocument = relationship('r1', 'officeDocument', 'xl/workbook.xml');
  const worksheet = relationship('r1', 'worksheet', 'worksheets/s1.xml');
  const survey = [surveyHeaders];
  assert.deepEqual((await importWorkbook(archive())).survey, survey);
  assert.deepEqual((await importWorkbook(archive([
    [rootPart, rels(relationship('r1', 'officeDocument', '/xl/workbook.xml'))],
    [workbookPart, rels(relationship('r1', 'worksheet', '/xl/worksheets/s1.xml'))],
  ]))).survey, survey);

  for (const [name, part, xml, reason] of [
    ['missing package relationship part', rootPart, null, /office-document/u],
    ['missing office-document role', rootPart, rels(relationship('r1', 'customXml', 'xl/workbook.xml')), /office-document/u],
    ['conflicting workbook path', rootPart, rels(relationship('r1', 'officeDocument', 'xl/worksheets/s1.xml')), /workbook target/u],
    ['multiple office-document relationships', rootPart, rels(officeDocument, relationship('r2', 'officeDocument', 'xl/alternate.xml')), /office-document/u],
    ['conflicting package relationship ID', rootPart, rels(officeDocument, relationship('r1', 'customXml', 'xl/alternate.xml')), /Duplicate package relationship/u],
    ['missing sheet relationship', workbookPart, rels(), /worksheet target/u],
    ['missing worksheet type', workbookPart, rels('<Relationship Id="r1" Target="worksheets/s1.xml"/>'), /worksheet relationship type/u],
    ['wrong worksheet type', workbookPart, rels(relationship('r1', 'sharedStrings', 'worksheets/s1.xml')), /worksheet relationship type/u],
    ['foreign relationship namespace', workbookPart, rels(worksheet).replace('http://schemas.openxmlformats.org/package/2006/relationships', 'urn:unrelated'), /relationship namespace/u],
  ]) {
    await t.test(name, async () => {
      await assert.rejects(importWorkbook(archive([[part, xml]])), reason);
      await assert.rejects(importWorkbook(archive([[part, xml], ['xl/worksheets/s1.xml', '<worksheet>']])), reason);
    });
  }
});

test('XML, relationships, sparse addresses and hidden formulas fail closed', async () => {
  for (const [part, text, reason] of [
    ['xl/worksheets/s1.xml', '<!DOCTYPE worksheet><worksheet/>', /document type/u],
    ['xl/worksheets/s1.xml', '<x>'.repeat(33) + '</x>'.repeat(33), /nesting/u],
    ['xl/worksheets/s1.xml', sheet('<row r="1001"/>'), /row/u],
    ['xl/worksheets/s1.xml', sheet('<row r="1"><c r="BM1"/></row>'), /column/u],
    ['xl/worksheets/s1.xml', sheet('<row r="1"><c r="A1" t="s"><v>1</v></c></row>'), /shared string/u],
    ['xl/_rels/workbook.xml.rels', rels('<Relationship TargetMode="External" Target="https://invalid.test"/>'), /External/u],
    ['xl/_rels/workbook.xml.rels', rels(relationship('r1', 'worksheet', '../escape.xml')), /target/u],
    ['[Content_Types].xml', '<Types><Override ContentType="application/vnd.ms-excel.sheet.macroEnabled.main+xml"/></Types>', /Active/u],
  ]) await assert.rejects(importWorkbook(archive([[part, text]])), reason);
  for (const cache of ['', '<v>18</v>']) {
    await assert.rejects(importWorkbook(archive([], [['xl/worksheets/hidden.xml',
      sheet(`<row r="1"><c r="A1"><f>1+1</f>${cache}</c></row>`)]])), /formulas/u);
  }
});

test('shared-string reuse is bounded by decoded text, including ignored sheets', async () => {
  const strings = ['xl/sharedStrings.xml', `<sst><si><t>${'x'.repeat(8192)}</t></si></sst>`];
  const rows = Array.from({ length: 513 }, (_, i) => `<row r="${i + 1}"><c r="A${i + 1}" t="s"><v>0</v></c></row>`).join('');
  await assert.rejects(importWorkbook(archive([], [strings, ['xl/worksheets/unused.xml', sheet(rows)]])), /Decoded workbook/u);
  await assert.rejects(importWorkbook(archive([], [['xl/sharedStrings.xml', `<sst><si><t>${'x'.repeat(8193)}</t></si></sst>`]])), /Shared string/u);
  const text = '=1+1 &lt;img src="https://invalid.test"/&gt;';
  const form = await importWorkbook(archive([['xl/worksheets/s1.xml', sheet(`<row r="1">${inline('A1', text)}</row>`)]]));
  assert.ok(form.survey[0][0].startsWith('=1+1 <img'));
});

test('worker analysis validates decoded forms and repair coordinates before processing', async () => {
  const book = { name: 'test.xlsx', demo: 'Scholarship', form: scholarship() };
  for (const form of [{ survey: Array(1001).fill([]) }, { survey: [Array(65).fill('')] },
    { survey: [['x'.repeat(8193)]] }, { survey: [[null]] },
    { survey: Array.from({ length: 513 }, () => ['x'.repeat(8192)]) }]) {
    await assert.rejects(analyze({ book: { ...book, form } }), /Invalid|oversized/u);
  }
  for (const column of [-1, 64, Infinity]) await assert.rejects(analyze({ book,
    repair: [{ row: 1, column, before: '', after: '' }] }), /repair/u);
  await assert.rejects(analyze({ demo: '__proto__' }), /demo/u);
  await assert.rejects(analyze({ previous: { ...book, form: { survey: 'bad' } }, demo: 'Scholarship' }), /form/u);
  assert.ok((await analyze({ book })).fields.length);
});

test('reports reject contradictory proof and incomplete counterexample records in both formats', async () => {
  const proof = await verifyRule(buildModel(scholarship('${age} >= 18')), scholarshipRule);
  const failure = await verifyRule(buildModel(scholarship()), scholarshipRule);
  for (const format of ['json', 'html']) {
    assert.ok(renderReport(proof, format));
    for (const record of [{ verdict: verdicts.verified }, { ...proof, complete: false }, { ...proof, reason: 'budget_exhausted' },
      { ...proof, budgetExhausted: true }, { ...proof, issues: [{ feature: 'unsupported' }] },
      { ...failure, counterexample: undefined }, { ...failure, counterexample: { ...failure.counterexample, engineVersion: '' } },
      { ...failure, replayEngines: ['odk-web-forms/1.2.0'] }, { ...failure, replayEngines: [null] }]) {
      assert.throws(() => renderReport(record, format), /evidence/u);
    }
    assert.throws(() => renderReport({ command: 'repair', verdict: verdicts.counterexample,
      baseline: [failure], candidates: [{ receipt: { checks: [{ before: failure, after: { ...proof, complete: false } }] } }] }, format), /evidence/u);
  }
});

test('T2-07 | A report cannot present a budget-stopped proof as Verified', () => {
  const rule = `When age >= ${scholarshipRule.value} then followup must be visible`;
  const proof = JSON.parse(execFileSync(process.execPath, ['apps/cli/src/cli.mjs', 'prove',
    'apps/web/src/scholarship-revised.xlsx', '--rule', rule], { cwd: new URL('../../', import.meta.url), encoding: 'utf8' }));
  assert.equal(JSON.parse(renderReport(proof, 'json')).verdict, verdicts.verified);
  assert.ok(renderReport(proof, 'html').includes(`<h2>${verdicts.verified}</h2>`));

  const stopped = { ...proof, complete: false, reason: 'budget_exhausted' };
  for (const format of ['json', 'html']) {
    assert.throws(() => renderReport(stopped, format), /evidence/u);
  }
});

test('report markup and JSON script delimiters stay literal; CSV quotes and neutralizes strings', () => {
  const text = '</pre><script>location="https://invalid.test"</script>&\"\'\u2028\u2029';
  const report = { verdict: verdicts.unsupported, text };
  assert.deepEqual(JSON.parse(renderReport(report, 'json')), { ...report, replayEngines: [] });
  assert.ok(!renderReport(report, 'json').includes('<'));
  const html = renderReport(report, 'html');
  assert.ok(!html.includes('<script>') && html.includes('&lt;/pre&gt;'));
  const values = ['=1+1', '+cmd', '-cmd', '@SUM(1)', '\tformula', '\rformula', '\nformula', '  =1', 'a,"b"\nc', -18, 'ordinary'];
  const fields = values.map((_, i) => `f${i}`), answers = Object.fromEntries(fields.map((field, i) => [field, values[i]]));
  const csv = respondentsCsv({ fields, respondents: [{ answers }] });
  for (const value of values.slice(0, 8)) assert.ok(csv.includes(`'${value}`));
  assert.ok(csv.includes('"a,""b""\nc"') && csv.includes(',-18,ordinary\r\n'));
});
