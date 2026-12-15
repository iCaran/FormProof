const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** @param {object & {verdict: string}} report @param {'json' | 'html'} format */
export function renderReport(report, format) {
  /** @param {object & {verdict: string}} value */
  const validate = (value) => {
    const record = /** @type {Record<string, any>} */ (value);
    if (!['Verified', 'Counterexample', 'Inconclusive', 'Unsupported'].includes(record.verdict) ||
      (record.schemaVersion !== undefined && record.schemaVersion !== 1) ||
      (record.replayEngines !== undefined && (!Array.isArray(record.replayEngines) ||
        record.replayEngines.some((id) => typeof id !== 'string' || !id.trim()))) ||
      (record.verdict === 'Verified' && (record.complete === false || record.budgetExhausted === true ||
        record.reason !== undefined || record.issues?.length))) throw new Error('Invalid report evidence.');
    if (record.verdict === 'Verified' && record.complete !== true &&
      !(record.command === 'bench' && Number.isSafeInteger(record.count) && record.count > 0 && record.checked === record.count) &&
      !(record.command === 'generate' && Array.isArray(record.respondents) && Array.isArray(record.outcomes)) &&
      !(record.command === 'repair' && Array.isArray(record.baseline) && record.baseline.length &&
        record.baseline.every((/** @type {{verdict: string}} */ result) => result.verdict === 'Verified'))) {
      throw new Error('Incomplete proof evidence.');
    }
    if (record.verdict === 'Counterexample' && !(record.command === 'repair' && Array.isArray(record.baseline))) {
      const example = record.counterexample;
      if (!example || typeof example.engineVersion !== 'string' || !example.engineVersion.trim() ||
        (record.replayEngines && !record.replayEngines.includes(example.engineVersion)) ||
        !example.answers || typeof example.answers !== 'object' || Array.isArray(example.answers) ||
        !Array.isArray(example.trace) || !example.trace.length ||
        typeof example.expectedVisible !== 'boolean' || typeof example.observedVisible !== 'boolean' ||
        example.expectedVisible === example.observedVisible) throw new Error('Invalid counterexample evidence.');
    }
  };
  const record = /** @type {Record<string, any>} */ (report);
  validate(report);
  if (record.command === 'repair' && Array.isArray(record.baseline)) {
    for (const result of record.baseline) validate(result);
    for (const candidate of record.candidates) for (const check of candidate.receipt.checks) {
      validate(check.before); validate(check.after);
    }
  }
  // Older reports recorded the engine only on confirmed counterexamples.
  const replayEngines = record.replayEngines ?? (record.verdict === 'Counterexample' && record.counterexample
    ? [record.counterexample.engineVersion] : []);
  const json = JSON.stringify({ ...report, replayEngines }, null, 2);
  if (format === 'json') return json.replace(/[<>&\u2028\u2029]/gu, (char) =>
    '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0')) + '\n';
  /** @param {string} text */
  const escape = (text) => text.replace(/[&<>"']/gu, (char) => htmlEntities[/** @type {keyof typeof htmlEntities} */ (char)]);
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>FormProof report</title>
<style>body{max-width:72rem;margin:2rem auto;padding:0 1rem;font:1rem/1.5 system-ui}pre{padding:1rem;background:#f1f5f9;color:#0f172a;white-space:pre-wrap;overflow-wrap:anywhere}</style>
<main><h1>FormProof report</h1><h2>${escape(report.verdict)}</h2>
<p>Replay engines · ${escape(replayEngines.join(', ') || 'None')}</p><pre>${escape(json)}</pre></main>
</html>
`;
}
