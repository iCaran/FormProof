import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../scripts/check-locked-tests.mjs', import.meta.url));

test('locked-path approval checks every PR commit using actual Git history', async (context) => {
  const cwd = mkdtempSync(join(tmpdir(), 'formproof-locked-check-'));
  context.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (args, input) => execFileSync('git', [
    '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    '-c', 'commit.gpgsign=false', ...args,
  ], { cwd, input, encoding: 'utf8' }).trim();
  git(['init', '-q', '--object-format=sha1']);
  const empty = git(['write-tree']);
  const base = git(['commit-tree', empty], 'Base\n');
  const blob = git(['hash-object', '-w', '--stdin'], 'fixture\n');
  function treeWith(path) {
    git(['read-tree', '--empty']);
    git(['update-index', '--add', '--cacheinfo', `100644,${blob},${path}`]);
    return git(['write-tree']);
  }
  const draftTree = treeWith('tests/acceptance-draft/probe.txt');
  const lockedTree = treeWith('Tests/Locked/probe.txt');
  const human = '\n\nCodex-Surface: none\n';
  const codex = '\n\nCodex-Surface: app\n';
  const commit = (tree, parent, trailers) => git(['commit-tree', tree, '-p', parent], 'Fixture' + trailers);
  const draft = commit(draftTree, base, codex);
  const locked = commit(lockedTree, draft, human);
  const aiLocked = commit(lockedTree, base, codex);
  const reverted = commit(empty, aiLocked, human);
  const duplicate = commit(lockedTree, base, human + 'Codex-Surface: app\n');
  const missing = commit(lockedTree, base, '');
  const side = commit(draftTree, base, human);
  const merge = git(['commit-tree', lockedTree, '-p', aiLocked, '-p', side], 'Merge' + human);
  const lockedSide = commit(lockedTree, base, human);
  const codexMerge = git(['commit-tree', lockedTree, '-p', lockedSide, '-p', side], 'Merge' + codex);
  const event = join(cwd, 'event.json');
  const current = join(cwd, 'current.json');
  const label = 'locked-tests-approved';
  const scenarios = [
    ['unrelated draft change without label passes', draft, [], 0, /PASS/],
    ['locked change without label fails', locked, [], 1, /requires the locked-tests-approved label/],
    ['locked change with label and human commit passes', locked, [label], 0, /PASS/],
    ['similar label fails', locked, [label + '-pending'], 1, /requires the locked-tests-approved label/],
    ['locked Codex commit with label fails', aiLocked, [label], 1, /requires exactly one Codex-Surface: none/],
    ['reverted locked edit still requires the label', reverted, [], 1, /requires the locked-tests-approved label/],
    ['reverted locked Codex edit with label fails', reverted, [label], 1, /requires exactly one Codex-Surface: none/],
    ['duplicate surface trailer fails', duplicate, [label], 1, /requires exactly one Codex-Surface: none/],
    ['missing surface trailer fails', missing, [label], 1, /requires exactly one Codex-Surface: none/],
    ['merge retains locked Codex commit and fails', merge, [label], 1, /requires exactly one Codex-Surface: none/],
    ['Codex merge touching locked path relative to its second parent fails', codexMerge, [label], 1,
      /requires exactly one Codex-Surface: none/],
    ['rerun after label removal fails', locked, [], 1, /requires the locked-tests-approved label/, locked, [label]],
    ['new head cannot pass an old run', draft, [], 1, /head or target branch has changed/, locked],
  ];
  const pr = (head, labels) => JSON.stringify({
    pull_request: { base: { sha: base, ref: 'main' }, head: { sha: head }, labels: labels.map((name) => ({ name })) },
  });
  for (const [name, head, labels, status, message, eventHead = head, eventLabels = labels] of scenarios) {
    await context.test(name, () => {
      writeFileSync(event, pr(eventHead, eventLabels));
      writeFileSync(current, pr(head, labels));
      const result = spawnSync(process.execPath, [script, current], {
        cwd, env: { ...process.env, GITHUB_EVENT_PATH: event }, encoding: 'utf8',
      });
      assert.equal(result.status, status, result.stderr || result.error?.message);
      assert.match(result.stdout + result.stderr, message);
    });
  }
});
