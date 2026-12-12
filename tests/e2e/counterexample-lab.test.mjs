import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import axe from 'axe-core';
import { chromium } from 'playwright-core';

const lab = 'http://formproof.test';
const receipts = 'evidence/receipts/browser';
const fixture = (suffix) => `tests/fixtures/scholarship${suffix}.xlsx`;
let dist, browser;

before(async () => {
  dist = mkdtempSync(join(tmpdir(), 'formproof-lab-'));
  execFileSync(process.execPath, ['scripts/build-web.mjs', dist]);
  mkdirSync(receipts, { recursive: true });
  browser = await chromium.launch({ channel: process.env.FORMPROOF_BROWSER_CHANNEL ?? 'chrome' });
});

after(async () => {
  await browser?.close();
  if (dist) rmSync(dist, { recursive: true, force: true });
});

async function keyboard(page, label) {
  const target = page.getByRole('button', { name: label });
  for (let count = 0; count < 24; count++) {
    if (await target.evaluate((element) => element === document.activeElement)) {
      await page.keyboard.press('Enter');
      return;
    }
    await page.keyboard.press('Tab');
  }
  assert.fail(`Could not reach ${label} with Tab`);
}

async function upload(page, path, label) {
  const chooser = page.waitForEvent('filechooser');
  await keyboard(page, label);
  await (await chooser).setFiles(path);
}

async function demo(page) {
  await keyboard(page, /Run scholarship demo/);
  await page.getByText('age = 18', { exact: true }).waitFor();
}

function revisionVerdict(page, verdict) {
  return page.getByRole('dialog').locator('p').filter({ hasText: /^Re-verification /u }).locator(`.chip.${verdict}`);
}

function journey(id, name, run, { mobile = false, holdFirstWorker = false } = {}) {
  test(name, async () => {
    const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 };
    const context = await browser.newContext({ viewport });
    context.setDefaultTimeout(5000);
    const unexpected = [];
    const audits = [];
    const workerRequested = Promise.withResolvers();
    const workerRelease = Promise.withResolvers();
    let workerHeld = false;
    try {
      await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
      try {
        await context.route('**/*', async (route) => {
          const url = new URL(route.request().url());
          const asset = url.pathname.slice(1) || 'index.html';
          if (url.origin !== lab || !/^[\w.-]+\.(html|css|js|xlsx)$/u.test(asset)) {
            unexpected.push(url.href);
            await route.abort();
            return;
          }
          if (holdFirstWorker && asset === 'analysis.worker.js' && !workerHeld) {
            workerHeld = true;
            workerRequested.resolve();
            await workerRelease.promise;
            // Cancelling intentionally closes the held request.
            await route.fulfill({ path: join(dist, asset) }).catch(() => {});
          } else {
            await route.fulfill({ path: join(dist, asset) });
          }
        });
        const page = await context.newPage();
        await page.goto(lab);
        const audit = async (state) => {
          await page.evaluate(axe.source);
          const { violations } = await page.evaluate(() => window.axe.run());
          const serious = violations.filter(({ impact }) => ['serious', 'critical'].includes(impact))
            .map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map(({ target }) => target) }));
          audits.push({ state, serious });
          assert.ok(!serious.length, `axe ${state}: ${JSON.stringify(serious)}`);
        };
        await run(page, audit, workerRequested.promise, workerRelease.resolve);
        assert.ok(audits.length, 'The journey must run an axe audit');
        assert.ok(!unexpected.length, `Unexpected network requests: ${unexpected.join(', ')}`);
      } finally {
        workerRelease.resolve();
        await context.tracing.stop({ path: `${receipts}/${id}.zip` });
        writeFileSync(`${receipts}/${id}.axe.json`, JSON.stringify(audits, null, 2) + '\n');
      }
    } finally {
      await context.close();
    }
  });
}

journey('cancel-restart', 'Cancel an in-flight check and restart the demo', async (page, audit, workerRequested, release) => {
  await keyboard(page, /Run scholarship demo/);
  await workerRequested;
  await keyboard(page, 'Cancel');
  await page.getByRole('status').getByText('Check cancelled.').waitFor();
  release();
  const panels = page.locator('.workspace');
  const before = await panels.boundingBox();
  await demo(page);
  await page.getByLabel('Verification scope').getByText(/2 profiles/u).waitFor();
  assert.deepEqual(await panels.boundingBox(), before, 'Finding arrival must preserve the workspace footprint');
  await audit('desktop findings');
  await page.screenshot({ path: `${receipts}/scholarship-1440.png`, fullPage: true });
  if (process.env.FORMPROOF_SCREENSHOTS) {
    mkdirSync('evidence/screens', { recursive: true });
    await page.screenshot({ path: 'evidence/screens/scholarship-1440.png', fullPage: true });
  }
}, { holdFirstWorker: true });

journey('mobile-replay', 'Navigate the mobile outline, graph and applicant replay by keyboard', async (page, audit) => {
  await demo(page);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await keyboard(page, 'Outline');
  await page.getByRole('heading', { name: 'Form outline' }).waitFor();
  await keyboard(page, 'Logic graph');
  await page.getByText('age → followup').waitFor();
  await keyboard(page, 'Findings');
  await audit('mobile findings');
  if (process.env.FORMPROOF_SCREENSHOTS) {
    mkdirSync('evidence/screens', { recursive: true });
    await page.screenshot({ path: 'evidence/screens/scholarship-390.png', fullPage: true });
  }
  await keyboard(page, /Open replay/);
  await keyboard(page, 'Fill next answer');
  assert.match(await page.getByRole('textbox', { name: 'Applicant age' }).inputValue(), /^18$/u);
  await page.getByText(/\$\{age\} > 18 → false/u).waitFor();
  await audit('mobile replay');
  await keyboard(page, 'survey!D3');
  assert.ok(await page.locator('#row-followup').evaluate((node) => node === document.activeElement));
}, { mobile: true });

journey('demo-repair', 'Apply the demo repair and inspect its verification receipt', async (page, audit) => {
  await demo(page);
  await keyboard(page, 'View repair');
  await page.getByRole('dialog').getByText(/\$\{age\} >= 18$/u).waitFor();
  await page.getByRole('dialog').getByText(/Re-verification receipt · Verified · \d+ search nodes/u).waitFor();
  if (process.env.FORMPROOF_B10_SCREENSHOT) await page.screenshot({ path: process.env.FORMPROOF_B10_SCREENSHOT, fullPage: true });
  await keyboard(page, 'Apply to demo copy & re-verify');
  await revisionVerdict(page, 'Verified').waitFor();
  await page.getByText(/\$\{age\} >= 18$/u).filter({ visible: true }).waitFor();
  await audit('mobile repair');
  const revised = await page.getByRole('link', { name: 'Download revised copy' }).getAttribute('href');
  assert.ok(revised?.endsWith('.xlsx'));
  await page.keyboard.press('Escape');
  await keyboard(page, 'Dark mode');
  await audit('dark findings');
}, { mobile: true });

journey('upload-revisions', 'Upload a workbook and recheck both partial and complete revisions', async (page, audit) => {
  await upload(page, fixture(''), 'Upload XLSX');
  await page.getByRole('textbox', { name: 'Visibility policy' }).fill('When age >= 18 then followup must be visible');
  await keyboard(page, 'Confirm & check');
  await page.getByText('age = 18', { exact: true }).waitFor();
  await keyboard(page, 'View repair');
  await upload(page, fixture('-partial'), 'Upload revised XLSX');
  await page.getByText('The previous applicant now meets the policy.').waitFor();
  await revisionVerdict(page, 'Counterexample').waitFor();
  await page.keyboard.press('Escape');
  await page.getByText('age = 19', { exact: true }).waitFor();
  await keyboard(page, 'View repair');
  await upload(page, join(dist, 'scholarship-revised.xlsx'), 'Upload revised XLSX');
  await revisionVerdict(page, 'Verified').waitFor();
  await audit('uploaded revision');
  await page.reload();
  await page.getByText('No workbook open').waitFor();
  await page.locator('.chip').waitFor({ state: 'detached' });
});

journey('reject-formulas', 'Reject a workbook with formulas and clear the previous verdict', async (page, audit) => {
  await demo(page);
  await upload(page, fixture('-formula'), 'Upload XLSX');
  await page.getByRole('status').getByText('Spreadsheet formulas are unsupported.').waitFor();
  await page.locator('.chip').waitFor({ state: 'detached' });
  await audit('rejected workbook');
});
