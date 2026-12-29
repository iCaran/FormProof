import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { hash, inputs, read, sheets } from '../../bench/collect.mjs';
import { configs } from '../../bench/run.mjs';
import { report } from '../../bench/report.mjs';

const rows = JSON.parse(read('bench/results/results.json'));
const rescored = JSON.parse(read('bench/results/after-parser-fix.json'));
test('the study reconciles every rule with its frozen draft and saved CLI evidence', () => {
  const policies = inputs();
  assert.deepEqual(rows.map(r => [r.config, r.id]), configs.flatMap(([key]) => policies.map(p => [key, p.id])));
  assert.throws(() => report([...rows, rows[0]]), /Invalid study cell/u);
  assert.throws(() => report(rows, rescored.slice(1)), /Invalid re-proof results/u);
  assert.throws(() => report([{ ...rows[0], verdicts: [] }]), /Invalid study cell/u);
  const hostile = report([{ ...rows[0], notes: ['<img src=x>'] }]);
  assert.ok(hostile.includes('&lt;img src=x&gt;') && !hostile.includes('<img'));
  for (const row of rows) {
    const dir = join('bench/results', row.config, row.id);
    assert.equal(hash(readFileSync(join(dir, 'form.xlsx'))), row.sha);
    const { raw, ...usage } = JSON.parse(read(join(dir, 'response.json')));
    assert.deepEqual(usage, Object.fromEntries(Object.keys(usage).map(k => [k, row[k]])));
    assert.deepEqual(Object.keys(JSON.parse(raw)).sort(), [...sheets].sort());
    const { rules } = policies.find(p => p.id === row.id);
    for (const [i, rule] of rules.entries()) {
      const proof = JSON.parse(read(join(dir, 'proof-' + (i + 1) + '.json')));
      assert.equal(proof.workbook.sha256, row.sha);
      assert.equal(proof.ruleText, rule);
      assert.equal(proof.verdict, row.verdicts[i]);
      if (proof.verdict === 'Verified') assert.ok(proof.complete && proof.match);
      if (proof.verdict === 'Counterexample') assert.ok(proof.counterexample?.engineVersion);
    }
  }
});

test('Study links work offline and show the draft counts on desktop and mobile', async t => {
  const dist = mkdtempSync(join(tmpdir(), 'fp-page-'));
  t.after(() => rmSync(dist, { recursive: true, force: true }));
  execFileSync(process.execPath, ['scripts/build-web.mjs', dist]);
  assert.ok(readFileSync(join(dist, 'style.css')).length < readFileSync('apps/web/src/style.css').length);
  const browser = await chromium.launch({ channel: process.env.FORMPROOF_BROWSER_CHANNEL ?? 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  await page.goto(pathToFileURL(join(dist, 'index.html')).href);
  await page.getByRole('link', { name: 'AI forms study' }).click();
  const full = rows.filter(r => r.verdicts.every(v => v === 'Verified')).length;
  assert.equal(await page.locator('h1').innerText(), full + ' of ' + rows.length + ' forms passed every visibility rule');
  assert.equal(await page.locator('table').first().locator('tbody td').count(), rows.length);
  const after = page.getByRole('region', { name: 'After the parser fix' });
  const checks = rescored.flatMap(row => row.verdicts);
  for (const verdict of ['Verified', 'Counterexample', 'Inconclusive', 'Unsupported']) {
    const total = checks.filter(value => value === verdict).length;
    assert.ok(await after.getByText(total + ' ' + verdict, { exact: true }).isVisible());
  }
  for (const [index, [config]] of configs.entries()) {
    const drafts = rescored.filter(row => row.config === config);
    const statuses = drafts.flatMap(row => row.verdicts);
    const passed = drafts.filter(row => row.verdicts.every(verdict => verdict === 'Verified')).length;
    const verified = statuses.filter(verdict => verdict === 'Verified').length;
    const cells = after.locator('tbody tr').nth(index).getByRole('cell');
    assert.deepEqual(await cells.allTextContents(), [passed + ' / ' + drafts.length, verified + ' / ' + statuses.length]);
  }
  mkdirSync('evidence/receipts/browser', { recursive: true });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 850 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: 'evidence/receipts/browser/study-' + width + '.png', fullPage: true });
  }
  await page.getByRole('link', { name: 'Counterexample Lab' }).click();
  await page.getByRole('heading', { name: 'Counterexample Lab' }).waitFor();
});
