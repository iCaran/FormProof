import { expect, test } from '@playwright/test';

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL, viewport: { width: 1100, height: 720 } });

test('the public scholarship form runs in a worker and shows the replayed verdict', async ({ page }) => {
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
});
