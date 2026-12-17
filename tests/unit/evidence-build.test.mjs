import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildEvidence, githubRows, labelReceipt, labels, parseTrailers } from '../../scripts/evidence-build.mjs';

test('never writes a token-like value from commit trailers or receipts to generated evidence', (context) => {
  const cwd = mkdtempSync(join(tmpdir(), 'formproof-evidence-redaction-'));
  context.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', [
    '-c', 'user.name=Evidence Test', '-c', 'user.email=evidence@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=' + join(cwd, 'no-hooks'), ...args,
  ], { cwd, encoding: 'utf8' }).trim();
  const token = 'ghp_' + 'FakeFixtureOnly'.repeat(3);
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m',
    `Evidence\n\nStage: Plan\nTask: A4\nCodex-Model: ${token}\nCodex-Session: ${token}`);
  const receiptDirectory = join(cwd, 'evidence', 'receipts');
  mkdirSync(receiptDirectory, { recursive: true });
  const receipt = join(receiptDirectory, token + '.json');
  writeFileSync(receipt, JSON.stringify({
    schemaVersion: 1, task: 'A4', gitSha: git('rev-parse', 'HEAD'),
    mode: token, commands: [{ name: token }],
  }));

  buildEvidence(cwd);

  const rootOutputs = readdirSync(cwd, { withFileTypes: true }).filter((entry) => entry.name !== '.git');
  const outputs = rootOutputs.flatMap((entry) => {
    const path = join(cwd, entry.name);
    return entry.isFile() ? [path] : readdirSync(path, { recursive: true, withFileTypes: true })
      .filter((child) => child.isFile()).map((child) => join(child.parentPath, child.name));
  }).filter((path) => path !== receipt);
  assert.ok(outputs.length >= 5);
  for (const path of outputs) {
    assert.ok(!path.includes(token), 'Generated filename contains a token');
    assert.ok(!readFileSync(path).includes(token), 'Generated file contains a token');
    if (!path.endsWith('.nojekyll')) assert.match(readFileSync(path, 'utf8'), /redacted/);
  }
});

test('reads case-insensitive trailers and leaves duplicate, blank and malformed values unknown', () => {
  const stage = 'Plan';
  const trailers = parseTrailers([
    'sTaGe: ' + stage, 'Task: invalid task', 'Codex-Effort:', 'Codex-Model: gpt-6',
    'Codex-Model: gpt-5', 'Codex-Surface=app', 'Codex-Session: Bearer temporary-value',
  ].join('\r\n'));
  assert.equal(trailers.Stage.value, stage.trim());
  assert.equal(trailers.Stage.label, labels.builder);
  for (const key of ['Task', 'Codex-Model', 'Codex-Effort', 'Codex-Surface']) {
    assert.match(trailers[key].value, /^unknown$/);
    assert.equal(trailers[key].label, labels.repo);
  }
  assert.match(trailers['Codex-Session'].value, /^\[redacted\]$/);
  assert.equal(trailers['Codex-Session'].label, labels.builder);
});

test('receipt provenance depends on a supported schema and full current commit SHA', () => {
  const head = 'a1'.repeat(20);
  const receipt = { schemaVersion: 1, gitSha: head };
  assert.equal(labelReceipt(receipt, head), labels.command);
  assert.equal(labelReceipt({ ...receipt, gitSha: 'b2'.repeat(20) }, head), labels.stale);
  assert.equal(labelReceipt({ ...receipt, gitSha: head.slice(0, 8) }, head), labels.repo);
  assert.equal(labelReceipt({ ...receipt, schemaVersion: 0 }, head), labels.repo);
});

test('remote PR, review and CI metadata stays Linked and remote failure leaves local evidence available', () => {
  const sha = 'a1'.repeat(20);
  const repo = 'example/project';
  const prefix = 'repos/' + repo;
  const commitPath = prefix + '/commits/' + sha;
  const data = new Map([
    [prefix, [{}]],
    [commitPath + '/pulls', [[{ number: 21, state: 'closed' }]]],
    [prefix + '/pulls/21/reviews', [[{ id: 99, state: 'APPROVED' }]]],
    [commitPath + '/check-runs', [{ check_runs: [{ id: 123, name: 'CI', conclusion: 'success' }] }]],
  ]);
  const commits = [{ sha }];
  const rows = githubRows(commits, repo, (path) => data.get(path)).get(sha);
  assert.deepEqual(rows.map(([label]) => label), Array.from(data.keys()).slice(1).map(() => labels.linked));
  assert.match(rows[1][2], /\/pull\/21#pullrequestreview-99$/);
  assert.match(rows[2][2], /\/checks\?check_run_id=123$/);
  assert.ok(!githubRows(commits, repo, () => null).has(sha));
});

test('regenerates from amended Git trailers and edited receipt SHA without retaining old stage pages', (context) => {
  const cwd = mkdtempSync(join(tmpdir(), 'formproof-evidence-'));
  context.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', [
    '-c', 'user.name=Evidence Test', '-c', 'user.email=evidence@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=' + join(cwd, 'no-hooks'), ...args,
  ], { cwd, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'Seed\n\nStage: Setup\nTask: A2\n\nStage: body only');
  const older = git('rev-parse', 'HEAD');
  git('commit', '-q', '--allow-empty', '-m', 'Evidence\n\nStage: Document\nTask: A3\nCodex-Session: <script>alert(1)</script>');
  const receiptPath = join(cwd, 'evidence/receipts');
  mkdirSync(receiptPath, { recursive: true });
  const receipt = (gitSha) => writeFileSync(join(receiptPath, 'A3.json'), JSON.stringify({
    schemaVersion: 1, task: 'A3', gitSha, passed: true,
  }));
  const read = (file) => readFileSync(join(cwd, file), 'utf8');
  const site = 'evidence-site/evidence/index.html';
  receipt(git('rev-parse', 'HEAD'));
  const sourceLink = 'https://github.com/example/project/commit/' + older;
  const narrative = 'Recorded <stage> summary. [Commit](' + sourceLink + ')';
  writeFileSync(join(cwd, 'evidence/stages.md'), '# Stage notes\n\n## Document\n\n' + narrative + '\n');
  buildEvidence(cwd);
  const first = read(site);
  assert.ok(first.includes('Command-observed</strong> | Gate receipt A3.json'));
  assert.ok(first.includes('Recorded &lt;stage&gt; summary.'));
  assert.ok(first.includes('<a href="' + sourceLink + '">Commit</a>'));
  assert.ok(read('evidence/by-stage/document.md').includes(narrative));
  assert.match(first, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(first, /Stage: Setup/);
  buildEvidence(cwd);
  assert.equal(read(site), first);
  git('commit', '-q', '--amend', '--allow-empty', '-m', 'Evidence\n\nStage:\nTask: A3');
  receipt(older);
  buildEvidence(cwd);
  assert.throws(() => read('evidence/by-stage/document.md'), { code: 'ENOENT' });
  assert.doesNotMatch(read(site), /Gate receipt A3\.json/);
  assert.match(read(site), /Repository-observed<\/strong> \| Stage: unknown/);
});
