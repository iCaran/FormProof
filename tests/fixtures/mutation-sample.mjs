export const mutationMode = process.env.FORMPROOF_MUTATION === '1';

/** @param {number} fullSize */
export function sampleSize(fullSize) {
  return mutationMode ? Math.min(32, fullSize) : fullSize;
}
