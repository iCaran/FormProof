import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspect } from '../../scripts/no-cheat.mjs';

test('selection detection survives seeded spacing, wrapping and quoting changes', () => {
  const whitespace = ['', ' ', '\n', '/* gap */'];
  let state = 0x4f9e;
  function next() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state >>> 16;
  }

  for (let trial = 0; trial < 128; trial++) {
    const selector = next() % 2 ? 'skip' : 'only';
    const quote = next() % 2 ? "'" : '"';
    const gap = whitespace[next() % whitespace.length];
    const access = next() % 2 ? `.${gap}${selector}` : `[${quote}${selector}${quote}]`;
    const snippet = `(it${gap}${access})("case ${trial}", () => {});`;
    assert.match(inspect('tests/property/generated.test.ts', snippet).join('\n'), /selector/);
    assert.ok(!inspect('tests/property/generated.test.ts', `const source = ${JSON.stringify(snippet)};`).length);
  }
});
