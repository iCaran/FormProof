import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../../node_modules/u5b/browser/package.json', import.meta.url));
const { chromium } = require('playwright-core');
const samples = [
  'Unreachable follow-up',
  'Unavailable REDCap code',
  'FHIR answer mismatch',
  'Literal instead of answer',
  'Reachable flow',
];
const selected = process.argv.slice(2);
for (const name of selected) {
  if (!samples.includes(name)) throw new Error(`Unknown FormPath sample: ${name}`);
}

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  for (const sample of selected.length ? selected : samples) {
    await page.goto('https://form-path.com/check', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: new RegExp(`^${sample}`) }).click();
    const definition = await page.getByRole('textbox', { name: 'Definition source' }).inputValue();
    const run = page.getByRole('button', { name: 'Run analysis', exact: true });
    await run.click();
    await page.getByText('Your result will appear here.').waitFor({ state: 'hidden' });
    await run.waitFor({ state: 'visible' });
    const report = (await page.locator('main').innerText()).split('Run analysis')[1].trim();
    console.log(JSON.stringify({
      sample,
      definitionSha256: createHash('sha256').update(definition).digest('hex'),
      report,
    }));
  }
} finally {
  await browser.close();
}
