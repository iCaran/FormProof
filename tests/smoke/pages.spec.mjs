import { expect, test } from '@playwright/test';

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL, viewport: { width: 1100, height: 720 } });

test('the public scholarship form runs in a worker and shows the replayed verdict', async ({ page }) => {
  const site = process.env.PAGES_URL;
  if (!site) throw new Error('Set PAGES_URL to the site to verify.');
  const revision = process.env.DEPLOYED_SHA;
  const target = new URL(site);
  if (revision) target.searchParams.set('revision', revision);

  const [, response] = await Promise.all([
    page.waitForEvent('worker', { predicate: (worker) => worker.url().endsWith('/check.worker.mjs') }),
    page.goto(target.href),
  ]);
  expect(response?.ok()).toBeTruthy();
  if (revision) await expect(page.locator('meta[name="formproof-revision"]')).toHaveAttribute('content', revision);
  await expect(page.getByRole('heading', { name: 'Scholarship eligibility' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText(/^Counterexample\s*Age 18\. Expected visible, observed hidden\.$/);
  await page.screenshot({ path: test.info().outputPath('scholarship.png') });
});
