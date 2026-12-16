import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { importWorkbook } from '../../apps/web/src/xlsx.ts';
import { renderReport } from '../../apps/cli/src/report.mjs';
import { archive, inline, sheet } from '../fixtures/hostile-workbook.mjs';

test('real worker bounds hostile messages, recovers, and renders workbook labels as literal text offline', async (t) => {
  for (const record of [{ verdict: 'Unsupported', schemaVersion: 2 }, { verdict: 'NotAVerdict' }]) {
    for (const format of ['json', 'html']) assert.throws(() => renderReport(record, format), /evidence/u);
  }
  for (const value of ['<v>1</v><v>8</v>', '<is><t>18</t></is>']) {
    const xml = sheet(`<row r="1"><c r="A1">${value}</c></row>`);
    await assert.rejects(importWorkbook(archive([['xl/worksheets/s1.xml', xml]])), /cell value/u);
  }
  const dist = mkdtempSync(join(tmpdir(), 'formproof-hostile-'));
  t.after(() => rmSync(dist, { recursive: true, force: true }));
  execFileSync(process.execPath, ['scripts/build-web.mjs', dist]);
  const browser = await chromium.launch({ channel: process.env.FORMPROOF_BROWSER_CHANNEL ?? 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage(), unexpected = [];
  page.setDefaultTimeout(4000);
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url()), asset = url.pathname.slice(1) || 'index.html';
    if (url.origin === 'https://formproof.test' && /^[\w.-]+\.(html|css|js)$/u.test(asset)) {
      await route.fulfill({ path: join(dist, asset) });
    } else { unexpected.push(url.href); await route.abort(); }
  });
  await page.goto('https://formproof.test');
  const messages = await page.evaluate(async () => {
    const worker = new Worker('/analysis.worker.js', { type: 'module' });
    const send = (request) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Worker response missing')), 3000);
      worker.onmessage = ({ data }) => { clearTimeout(timer); resolve(data); };
      worker.postMessage(request);
    });
    try {
      const invalid = await send({ book: { name: 'bad.xlsx', form: { survey: [[null]] } } });
      const survey = [['type', 'name', 'label'], ...Array.from({ length: 511 }, (_, i) => ['text', `f${i}`, 'x'.repeat(8192)])];
      const oversized = await send({ book: { name: 'large.xlsx', form: { survey } } });
      const clean = await send({ demo: 'Scholarship' });
      return { invalid, oversized, clean };
    } finally { worker.terminate(); }
  });
  assert.match(messages.invalid.error, /Invalid/u);
  assert.match(messages.oversized.error, /response exceeds/u);
  assert.ok(!messages.invalid.snapshot && !messages.oversized.snapshot && messages.clean.snapshot.fields.length);
  t.diagnostic('Worker rejected malformed and oversized messages, then completed a fresh request.');
  const label = '<img src="https://invalid.test" onerror="alert(1)">';
  const xml = sheet(`<row r="1">${inline('A1', 'type')}${inline('B1', 'name')}${inline('C1', 'label')}</row>` +
    `<row r="2">${inline('A2', 'text')}${inline('B2', 'title')}${inline('C2', label.replace(/</gu, '&lt;').replace(/>/gu, '&gt;'))}</row>`);
  const file = archive([['xl/worksheets/s1.xml', xml]]);
  await page.locator('#file').setInputFiles({ name: file.name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(await file.arrayBuffer()) });
  await page.locator('#outline').getByText(label, { exact: true }).waitFor();
  assert.ok(!await page.locator('img, iframe').count() && !unexpected.length);
  mkdirSync('evidence/receipts/browser', { recursive: true });
  await page.screenshot({ path: 'evidence/receipts/browser/R3-hostile-workbook.png', fullPage: true });
});
