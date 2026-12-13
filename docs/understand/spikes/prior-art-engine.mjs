import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';

const lab = new URL('../../../node_modules/u5b/', import.meta.url);
const require = createRequire(new URL('odk/package.json', lab));
const started = performance.now();
const { JSDOM } = require('jsdom');
const { window } = new JSDOM('', { url: 'https://odk.invalid/' });
for (const name of [
  'window', 'document', 'DOMParser', 'XMLSerializer', 'Document', 'Element', 'Node',
  'XPathResult', 'HTMLElement', 'localStorage',
]) {
  globalThis[name] = name === 'window' ? window : window[name];
}

// The shipped XPath parser bundle reads CommonJS globals during ESM startup.
const entry = require.resolve('@getodk/xforms-engine');
globalThis.__dirname = dirname(entry);
globalThis.module = { exports: {} };
const { createInstance } = await import(pathToFileURL(entry)).finally(() => {
  delete globalThis.__dirname;
  delete globalThis.module;
});
const loaded = performance.now();
const xml = readFileSync(new URL('fixtures/T01.xml', lab), 'utf8');
const form = await createInstance(xml);
const initialized = performance.now();
const find = name => form.root.currentState.children.find(node => node.currentState.reference === `/data/${name}`);
const age = find('age');
const followup = find('adult_followup');
assert.ok(age && followup);

const outcomes = [18, 19].map(answer => {
  age.setValue(answer);
  assert.equal(age.currentState.value, BigInt(answer));
  return { answer, stored: Number(age.currentState.value), relevant: followup.currentState.relevant };
});
assert.deepEqual(outcomes, [
  { answer: 18, stored: 18, relevant: false },
  { answer: 19, stored: 19, relevant: true },
]);
console.log(JSON.stringify({
  outcomes,
  setupMs: Math.round(loaded - started),
  formLoadMs: Math.round(initialized - loaded),
  twoAnswersMs: Math.round(performance.now() - initialized),
}));
window.close();
