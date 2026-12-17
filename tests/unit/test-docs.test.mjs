import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runCommand, testableFences } from '../../scripts/test-docs.mjs';

test('docs check reads marked commands, ignores examples, and reports their source lines', () => {
  const sections = [
    { marker: '```sh testable setup', close: '```', phase: 'setup', line: 9, command: 'npm ci' },
    { marker: '~~~sh testable', close: '~~~', phase: 'verify', line: 12, command: 'npm run gate:fast' },
    { marker: '```sh testable preview', close: '```', phase: 'preview', line: 15, command: 'node scripts/preview.mjs' },
  ];
  const markdown = [
    '````markdown', '```sh testable', 'ignored', '```', '````',
    '```sh', 'ignored', '```',
    ...sections.flatMap(({ marker, command, close }) => [marker, command, close]),
  ].join('\r\n');
  assert.deepEqual(testableFences(markdown, 'README.md'), sections.map(({ phase, line, command }) => ({
    phase, location: `README.md:${line}`, commands: [command],
  })));
});

test('docs check rejects empty and unclosed marked fences', () => {
  assert.throws(() => testableFences('```sh testable\n```', 'README.md'), /README\.md:1: empty/);
  assert.throws(() => testableFences('```sh testable\nnpm ci', 'README.md'), /README\.md:1: unclosed/);
});

test('docs check treats a nonzero command exit as a failure', () => {
  assert.throws(() => runCommand(process.execPath, ['-e', 'process.exit(7)']), /Command failed \(7\)/);
});
