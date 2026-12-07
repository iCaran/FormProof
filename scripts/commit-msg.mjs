import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { root } from './files.mjs';

const validators = {
  task: /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*\d$/,
  stage: /^[A-Z][A-Za-z]*(?:[ -][A-Za-z]+)*$/,
};

function git(args, input) {
  return execFileSync('git', args, { cwd: root, input, encoding: 'utf8' });
}

export function validateTrailers(message) {
  const block = git(['interpret-trailers', '--parse', '--no-divider'], message);
  const trailers = new Map();
  for (const line of block.trimEnd().split(/\r?\n/)) {
    const delimiter = line.indexOf(':');
    if (delimiter < 0) continue;
    const key = line.slice(0, delimiter).trim().toLowerCase();
    const values = trailers.get(key) ?? [];
    values.push(line.slice(delimiter + 1).trim());
    trailers.set(key, values);
  }
  return Object.entries(validators).flatMap(([key, pattern]) => {
    const values = trailers.get(key);
    const label = key[0].toUpperCase() + key.slice(1);
    return values?.length === 1 && pattern.test(values[0])
      ? []
      : [`Commit message requires exactly one valid ${label} trailer (see AGENTS.md).`];
  });
}

function requireValid(message, description = 'commit-msg') {
  const findings = validateTrailers(message);
  if (findings.length) throw new Error(`${description}: ${findings.join(' ')}`);
}

export function checkCommitMessage(path) {
  if (!path) throw new Error('Usage: node scripts/commit-msg.mjs <message-file>');
  const message = git(['stripspace', '--strip-comments'], readFileSync(path));
  requireValid(message);
}

function checkRange(base, head) {
  if (![base, head].every((sha) => /^[0-9a-f]{40}$/.test(sha ?? ''))) {
    throw new Error('Expected full Git commit SHAs for base and head.');
  }
  const commits = git(['rev-list', `${base}..${head}`]).trim().split(/\r?\n/).filter(Boolean);
  if (!commits.length) throw new Error('No commits found in PR range.');
  for (const sha of commits) requireValid(git(['show', '-s', '--format=%B', sha]), sha);
  console.log(`commit-msg: checked ${commits.length} commit(s)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [path, base, head] = process.argv.slice(2);
    if (path === '--install') {
      git(['config', '--local', 'core.hooksPath', '.githooks']);
      console.log('Installed FormProof Git hooks.');
    } else if (path === '--range') {
      checkRange(base, head);
    } else {
      checkCommitMessage(path);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
