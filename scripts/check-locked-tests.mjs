import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readTrailerBlock } from './commit-msg.mjs';

const approvalLabel = 'locked-tests-approved';
const lockedPath = ':(top,icase)tests/locked';

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' });
}

function check({ pull_request: pr }) {
  const base = pr?.base?.sha;
  const head = pr?.head?.sha;
  if (![base, head].every((sha) => /^[a-f0-9]{40}$/.test(sha ?? '')) || !Array.isArray(pr.labels)) {
    throw new Error('Expected PR base and head commit SHAs and labels.');
  }
  const commits = git('rev-list', `${base}..${head}`).trim().split('\n').filter(Boolean);
  const approved = pr.labels.some((label) => label.name === approvalLabel);
  let lockedCommits = 0;
  for (const commit of commits) {
    // Compare merges to every parent, and treat renames into or out of the folder as changes.
    if (!git('diff-tree', '--root', '-m', '-r', '--no-commit-id', '--name-only',
      '-z', '--no-renames', commit, '--', lockedPath)) continue;
    if (!approved) throw new Error(`${commit} touches tests/locked/ and requires the ${approvalLabel} label.`);

    const message = git('show', '-s', '--format=%B', '--no-notes', '--no-show-signature', commit);
    const trailers = readTrailerBlock(execFileSync('git', ['interpret-trailers', '--parse', '--no-divider'],
      { input: message, encoding: 'utf8' }));
    const surface = trailers.get('codex-surface');
    if (surface?.length !== 1 || surface[0] !== 'none') {
      throw new Error(`${commit} touches tests/locked/ and requires exactly one Codex-Surface: none trailer.`);
    }
    lockedCommits += 1;
  }
  console.log(`locked-tests: PASS (${lockedCommits} locked-path commit(s))`);
}

try {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const current = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  if (event.pull_request.head.sha !== current.pull_request.head.sha ||
      event.pull_request.base.ref !== current.pull_request.base.ref) {
    throw new Error('The PR head or target branch has changed since this run was triggered.');
  }
  check(current);
} catch (error) {
  console.error(`locked-tests: FAIL (${error.message})`);
  process.exitCode = 1;
}
