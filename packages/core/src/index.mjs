export * from './expression.ts';
export * from './model.ts';
export * from './subset.ts';
export * from './verify.ts';
export * from './rule.ts';
export * from './replay.ts';

/** @typedef {{ minAge: number, maxAge: number, operator: '>' | '>=', threshold: number }} ScholarshipForm */

export const scholarshipForm = Object.freeze(/** @type {const} */ ({
  minAge: 17,
  maxAge: 19,
  operator: '>',
  threshold: 18,
}));
export const eligibleAge = 18;

/** @param {ScholarshipForm} form @param {number} age */
function replayHiddenFollowup(form, age) {
  if (age < form.minAge || age > form.maxAge || age < eligibleAge || !Number.isSafeInteger(age)) return false;
  return !(form.operator === '>' ? age > form.threshold : age >= form.threshold);
}

/** @param {ScholarshipForm} form @param {number} [budget] */
export function checkScholarship(form, budget = 1000) {
  const replayEngines = /** @type {string[]} */ ([]);
  if (![form.minAge, form.maxAge, form.threshold].every(Number.isSafeInteger) ||
      (form.operator !== '>' && form.operator !== '>=')) {
    return /** @type {const} */ ({ verdict: 'Unsupported', reason: 'Unsupported age or visibility condition.', replayEngines });
  }

  // The search works with the smallest visible integer. Replay uses the original comparison.
  const firstVisibleAge = form.threshold + (form.operator === '>' ? 1 : 0);
  let checked = 0;
  for (let age = Math.max(form.minAge, eligibleAge); age <= form.maxAge; age++) {
    if (checked >= budget) {
      return /** @type {const} */ ({ verdict: 'Inconclusive', reason: 'The search budget ran out.', replayEngines });
    }
    checked++;
    if (age < firstVisibleAge) {
      replayEngines.push('formproof-scholarship-replay/1');
      return replayHiddenFollowup(form, age)
        ? /** @type {const} */ ({ verdict: 'Counterexample', age, replayEngines })
        : /** @type {const} */ ({ verdict: 'Inconclusive', reason: 'The applicant could not be replayed.', replayEngines });
    }
  }
  return checked
    ? /** @type {const} */ ({ verdict: 'Verified', replayEngines })
    : /** @type {const} */ ({ verdict: 'Inconclusive', reason: 'No eligible applicant matched the rule.', replayEngines });
}
