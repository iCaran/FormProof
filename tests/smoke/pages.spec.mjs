import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL, viewport: { width: 1100, height: 720 } });

test('the public evidence index links to reachable proof', async ({ page, request }) => {
  test.setTimeout(600_000);
  const site = process.env.PAGES_URL;
  if (!site) throw new Error('Set PAGES_URL to the site to verify.');
  const target = new URL(site);
  target.pathname = target.pathname.replace(/\/?$/u, '/') + 'evidence/';
  target.search = '';
  target.hash = '';

  const response = await page.goto(target.href);
  expect(response?.status() === 200, target.href).toBeTruthy();
  await expect(page.getByRole('heading', { level: 1, name: 'FormProof evidence', exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('evidence-index.png') });

  const links = await page.locator('main a[href]').evaluateAll((anchors) =>
    [...new Set(anchors.map((anchor) => anchor.href))]);
  expect(links.length, 'evidence index must contain proof links').toBeGreaterThan(0);
  for (let i = 0; i < links.length; i += 8) {
    await Promise.all(links.slice(i, i + 8).map(async (url) => {
      const proof = await request.get(url);
      expect(proof.status() === 200, `${url} returned ${proof.status()}`).toBeTruthy();
      await proof.dispose();
    }));
  }
});

test('the scholarship tutorial replays, repairs, and checks a new rule', async ({ page }) => {
  const site = process.env.PAGES_URL;
  if (!site) throw new Error('Set PAGES_URL to the site to verify.');
  const revision = process.env.DEPLOYED_SHA;
  const replayLabel = 'Replay engines · formproof-replay/1';
  const target = new URL(site);
  if (revision) target.searchParams.set('revision', revision);

  const response = await page.goto(target.href);
  expect(response?.ok()).toBeTruthy();
  if (revision) await expect(page.locator('meta[name="formproof-revision"]')).toHaveAttribute('content', revision);
  await expect(page.getByRole('heading', { name: 'Counterexample Lab' })).toBeVisible();
  await Promise.all([
    page.waitForEvent('worker', { predicate: (worker) => worker.url().endsWith('/analysis.worker.js') }),
    page.getByRole('button', { name: /Run scholarship demo/ }).click(),
  ]);
  const finding = page.locator('#finding');
  await expect(finding.locator('.chip.Counterexample')).toBeVisible();
  await expect(finding.getByText(replayLabel, { exact: true })).toBeVisible();
  await expect(page.getByText('age = 18', { exact: true })).toBeVisible();
  await expect(page.getByText('Expected visible · observed hidden', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Open replay/ }).click();
  await page.getByRole('button', { name: 'Fill next answer' }).click();
  await expect(page.getByRole('dialog').getByText(/\$\{age\} > 18 → false/)).toBeVisible();
  await expect(page.getByRole('dialog').getByText(replayLabel, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'survey!D3', exact: true })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'View repair', exact: true }).click();
  await page.getByRole('button', { name: 'Apply to demo copy & re-verify', exact: true }).click();
  const repairVerdict = page.getByRole('dialog').locator('p').filter({ hasText: /^Re-verification /u });
  await expect(repairVerdict.locator('.chip.Verified')).toBeVisible();
  await expect(page.getByRole('dialog').getByText('The previous applicant now meets the policy.', { exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('scholarship.png') });
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  const tutorial = readFileSync(new URL('../../docs/tutorial.md', import.meta.url), 'utf8');
  const rule = /^\x60{3}text\r?\n([^\r\n]+)\r?\n\x60{3}$/mu.exec(tutorial)?.[1];
  expect(rule, 'copyable visibility policy in docs/tutorial.md').toBeTruthy();
  await page.getByRole('textbox', { name: 'Visibility policy' }).fill(rule);
  await expect(finding.locator('.chip.Verified')).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirm & check' }).click();
  await expect(finding.locator('.chip.Verified')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('scholarship-custom-rule.png') });
});
