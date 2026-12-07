import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { validateTrailers } from '../../scripts/commit-msg.mjs';

test('trailer block detection agrees with Git trailer formatting', () => {
  const messages = [
    'Change\n\nTask: A1\nStage: Plan\n',
    'Task: A1\nStage: Plan\n\nChange\n',
    'Change\n\nTask: A1\n',
    'Change\n\nStage: Plan\n',
    'Change\n\nTask: A1\nStage: Plan\nSigned-off-by: Example\n',
    'Change\n\nTask: A1\nStage: Plan\n\nMore prose\n',
    'Change\n\nTask: A1b\nStage: Plan\nCodex-Model: gpt-6.2-sol\nCodex-Effort: medium\nCodex-Surface: app\n',
    'Change\n\nTask: A1b\nStage: Plan\nCodex-Model: none\nCodex-Effort: none\nCodex-Surface: none\n',
  ];
  const required = ['Task', 'Stage', 'Codex-Model', 'Codex-Effort', 'Codex-Surface'];
  const cwd = mkdtempSync(join(tmpdir(), 'formproof-trailers-'));
  const git = (args, input) => execFileSync('git', args, { cwd, input, encoding: 'utf8' }).trim();
  try {
    git(['init', '--quiet']);
    const tree = git(['mktree'], '');
    for (const message of messages) {
      const commit = git([
        '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
        'commit-tree', tree, '-F', '-',
      ], message);
      const native = git(['show', '-s', '--format=%(trailers:only,unfold)', commit]);
      const keys = Array.from(native.matchAll(/^([\w-]+): /gm), (match) => match[1]);
      const errors = validateTrailers(message);
      assert.deepEqual(errors.map((error) => /valid ([\w-]+) trailer/.exec(error)[1]),
        required.filter((key) => !keys.includes(key)));
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
