import { eligibleAge, scholarshipForm } from '../../../packages/core/src/index.mjs';

const vendor = new URL('./preact.mjs', import.meta.url).href;
/** @type {typeof import('preact')} */
const { h, render } = await import(vendor);
const resultRegion = document.querySelector('#result');
if (!resultRegion) throw new Error('The verdict region is missing');

/** @typedef {ReturnType<typeof import('../../../packages/core/src/index.mjs').checkScholarship>} Result */

/** @param {Result | { verdict: 'Inconclusive', reason: string }} result */
function Verdict({ verdict, ...evidence }) {
  const detail = 'age' in evidence
    ? `Age ${evidence.age}. Expected visible, observed hidden.`
    : 'reason' in evidence ? evidence.reason : 'Every eligible applicant sees the follow-up.';
  return h('div', null, h('strong', { class: 'verdict' }, verdict), h('p', null, detail));
}

const rule = document.querySelector('#rule');
const form = document.querySelector('#form');
if (rule) rule.textContent = `Applicants aged ${eligibleAge} and older must see the scholarship follow-up.`;
if (form) form.textContent = `The form accepts ages ${scholarshipForm.minAge}–${scholarshipForm.maxAge} and shows the follow-up only when age ${scholarshipForm.operator} ${scholarshipForm.threshold}.`;

render('Checking the built-in form…', resultRegion);
const worker = new Worker(new URL('./check.worker.mjs', import.meta.url), { type: 'module' });
worker.addEventListener('message', (event) => {
  render(h(Verdict, event.data), resultRegion);
  worker.terminate();
}, { once: true });
worker.addEventListener('error', () => {
  render(h(Verdict, { verdict: 'Inconclusive', reason: 'The check could not run in the worker. Reload the page to retry.' }), resultRegion);
  worker.terminate();
}, { once: true });
