import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { buildModel, replayCandidate } from '../../packages/core/src/index.mjs';
import { coverage, scholarship, scholarshipExpectations, scholarshipRule, verdicts } from '../acceptance-draft/fixtures.mjs';
import { archive, inline, sheet } from '../fixtures/hostile-workbook.mjs';

const rule = `When age >= ${scholarshipRule.value} then followup must be visible`;
const { engineVersion } = replayCandidate(buildModel(scholarship()), scholarshipRule, scholarshipExpectations.original.answers);
const sample = 'tests/fixtures/scholarship';
const marker = `</pre><img id="formproof-probe" src="https://example.invalid/report-probe"> & 'quoted' <script type="application/json">{"sample":true}</script>`;

function release(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'formproof-release-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const artifact = 'formproof.mjs';
  execFileSync(process.execPath, ['scripts/build-cli.mjs', join(cwd, artifact)]);
  function invoke(...args) {
    const result = spawnSync(process.execPath, [artifact, ...args], { cwd, encoding: 'utf8', timeout: 8000 });
    if (result.error) throw result.error;
    return result;
  }
  return { cwd, invoke, run(...args) {
    const result = invoke(...args);
    assert.ok(!result.stderr, result.stderr);
    return result;
  } };
}

test('The standalone CLI runs from a directory containing only the artifact and inputs', (t) => {
  const { cwd, run } = release(t);
  for (const [source, name] of [[`${sample}.xlsx`, 'original.xlsx'],
    [`${sample}-unreachable.xlsx`, 'unreachable.xlsx'], ['apps/web/src/scholarship-revised.xlsx', 'revised.xlsx']]) {
    copyFileSync(source, join(cwd, name));
  }
  for (const [workbook, extra, verdict, code] of [
    ['revised.xlsx', [], verdicts.verified, 0], ['original.xlsx', [], verdicts.counterexample, 1],
    ['revised.xlsx', ['--max-nodes', '0'], verdicts.inconclusive, 2],
  ]) {
    const { status, stdout } = run('prove', `--rule=${rule}`, ...extra, '--', workbook);
    assert.equal(status, code);
    const report = JSON.parse(stdout);
    assert.equal(report.verdict, verdict);
    assert.deepEqual(report.replayEngines, code === 1 ? [engineVersion] : []);
    if (extra.length) assert.equal(report.reason, coverage.exhausted);
    if (code === 1) {
      assert.deepEqual(report.counterexample.answers, scholarshipExpectations.original.answers);
      assert.equal(report.counterexample.engineVersion, engineVersion);
      assert.ok(report.counterexample.trace.some(({ source }) =>
        source === scholarshipExpectations.original.source));
      const html = run('prove', workbook, `--rule=${rule}`, '--format', 'html');
      assert.equal(html.status, status);
      assert.match(html.stdout, /<p>Replay engines · formproof-replay\/\d+<\/p>/u);
      assert.doesNotMatch(html.stdout, /odk/iu);
    }
  }
  assert.ok(!run('check', 'original.xlsx').status);
  const scan = run('check', 'unreachable.xlsx');
  assert.ok(scan.status > 1 && JSON.parse(scan.stdout).findings.some(({ field }) => field === scholarshipRule.target));
  const count = '4';
  const bench = run('bench', '--seed', '716807', '--count', count);
  assert.ok(!bench.status && JSON.parse(bench.stdout).checked === Number(count));
  const generated = run('generate', 'original.xlsx');
  const csv = run('generate', 'original.xlsx', '--format', 'csv');
  const { fields, respondents } = JSON.parse(generated.stdout);
  assert.ok(!generated.status && !csv.status && respondents.length);
  assert.deepEqual(csv.stdout.split('\r\n').slice(0, -1), [fields.join(','), ...respondents.map(({ answers }) =>
    fields.map((field) => answers[field] ?? '').join(','))]);
  const repair = run('repair', 'original.xlsx', `--rule=${rule}`, '--rule=When age < 18 then followup must be hidden');
  const { candidates, replayEngines } = JSON.parse(repair.stdout);
  assert.deepEqual(replayEngines, [engineVersion]);
  assert.ok(candidates.length && candidates.every(({ receipt }) => receipt.checks.length === 2 &&
    receipt.checks.every(({ after }) => after.verdict === verdicts.verified)));
});

test('The standalone CLI emits a verdict only for an imported workbook and a bound policy', async (t) => {
  const { cwd, invoke, run } = release(t);
  copyFileSync(`${sample}.xlsx`, join(cwd, 'original.xlsx'));
  copyFileSync(`${sample}-formula.xlsx`, join(cwd, 'formula.xlsx'));
  const unsupported = archive([['xl/worksheets/s1.xml', sheet(
    `<row r="1">${inline('A1', 'type')}${inline('B1', 'name')}${inline('C1', 'relevant')}</row>` +
    `<row r="2">${inline('A2', 'integer')}${inline('B2', 'age')}</row>` +
    `<row r="3">${inline('A3', 'integer')}${inline('B3', 'followup')}${inline('C3', '${age} &gt;= 18')}</row>`,
  )]]);
  writeFileSync(join(cwd, 'unsupported.xlsx'), new Uint8Array(await unsupported.arrayBuffer()));

  const missingTarget = 'When age >= 18 then missing must be visible';
  for (const [name, args, diagnostic] of [
    ['rejected workbook', ['prove', 'formula.xlsx', `--rule=${rule}`], /spreadsheet formulas/iu],
    ['invalid rule syntax', ['prove', 'original.xlsx', '--rule=invalid rule'], /expected when condition/iu],
    ['invalid operand type', ['prove', 'original.xlsx', '--rule=When age = yes then followup must be visible'],
      /invalid antecedent/iu],
    ['unknown policy antecedent', ['prove', 'original.xlsx', '--rule=When missing >= 18 then followup must be visible'],
      /invalid antecedent/iu],
    ['unknown policy target', ['prove', 'original.xlsx', `--rule=${missingTarget}`], /invalid target/iu],
    ['unbound second repair policy', ['repair', 'original.xlsx', `--rule=${rule}`, `--rule=${missingTarget}`],
      /invalid target/iu],
  ]) {
    await t.test(name, () => {
      const { status, stdout, stderr } = invoke(...args);
      assert.ok(status > 0);
      assert.ok(!stdout, stdout);
      assert.match(stderr, diagnostic);
    });
  }
  await t.test('unsupported dependency of a bound policy', () => {
    const { status, stdout } = run('prove', 'unsupported.xlsx', `--rule=${rule}`);
    assert.ok(status > 0);
    const report = JSON.parse(stdout);
    assert.equal(report.verdict, verdicts.unsupported);
    assert.ok(report.issues.some(({ source, feature }) => source === 'survey!C3' && /source may be empty or inactive/iu.test(feature)));
  });
});

test('The standalone HTML report preserves hostile workbook text as text', async (t) => {
  const { cwd, run } = release(t);
  const workbook = 'hostile.xlsx';
  copyFileSync(`${sample}-report-text.xlsx`, join(cwd, workbook));
  const json = run('check', workbook);
  const report = JSON.parse(json.stdout);
  assert.ok(report.issues.some(({ feature }) => feature.includes(marker)) && !json.stdout.includes('<img'));
  const { status, stdout } = run('check', workbook, '--format', 'html');
  assert.equal(status, json.status);
  const path = join(cwd, 'report.html');
  writeFileSync(path, stdout);
  const browser = await chromium.launch({ channel: process.env.FORMPROOF_BROWSER_CHANNEL ?? 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const requests = [];
  await page.route(/^https?:/u, async (route) => { requests.push(route.request().url()); await route.abort(); });
  await page.goto(pathToFileURL(path).href);
  await page.getByText('Replay engines · None', { exact: true }).waitFor();
  assert.deepEqual(JSON.parse(await page.locator('pre').textContent()), report);
  assert.ok(!await page.locator('img, script, a').count() && !requests.length);
  if (process.env.FORMPROOF_SCREENSHOTS) await page.screenshot({ path: 'apps/cli/dist/report.png', fullPage: true });
});
