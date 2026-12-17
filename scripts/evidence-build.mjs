import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readTrailerBlock, validTrailerValue } from './commit-msg.mjs';
import { root } from './files.mjs';

export const labels = {
  builder: 'Builder-reported',
  repo: 'Repository-observed',
  command: 'Command-observed',
  linked: 'Linked',
  stale: 'Stale',
};
const unknown = 'unknown';
const trailerKeys = ['Stage', 'Task', 'Codex-Model', 'Codex-Effort', 'Codex-Surface', 'Codex-Session'];
const fullSha = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const stageHeader = '# Repository-observed | Evidence by stage';

function redact(text) {
  // Recognize credential syntax, common provider prefixes and long opaque strings.
  return text
    .replace(/\bBearer\s+\S+|\b(?:[\w-]*(?:token|secret|password|api[_-]?key))\s*[:=]\s*(?:"[^"]*"|'[^']*'|\S+)/gi, '[redacted]')
    .replace(/(?:https?:\/\/)[^\s/]+@/gi, 'https://[redacted]@')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[redacted]')
    .replace(/\b(?:gh[pousr]_|github_pat_|sk[-_]|xox[baprs]-|glpat-|AKIA|ASIA)[\w.-]+/gi, '[redacted]')
    .replace(/[\w+/=-]{24,}/g, (word) => uuid.test(word) ? word : '[redacted]');
}

function clean(value) {
  if (typeof value === 'boolean' || Number.isSafeInteger(value)) return String(value);
  if (typeof value !== 'string') return unknown;
  return redact(value.replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ').trim()).slice(0, 160) || unknown;
}

export function parseTrailers(block) {
  const values = readTrailerBlock(block);
  return Object.fromEntries(trailerKeys.map((key) => {
    const candidates = values.get(key.toLowerCase()) ?? [];
    const [raw] = candidates;
    if (candidates.length !== 1 || !validTrailerValue(key, raw)) {
      return [key, { label: labels.repo, value: unknown }];
    }
    const value = clean(raw);
    return [key, { label: labels.builder, value }];
  }));
}

export function labelReceipt(receipt, head) {
  if (receipt?.schemaVersion !== 1 || typeof receipt.gitSha !== 'string' ||
    !fullSha.test(receipt.gitSha)) return labels.repo;
  return receipt.gitSha.toLowerCase() === head ? labels.command : labels.stale;
}

function run(command, args, cwd) {
  return spawnSync(command, args, {
    cwd, encoding: 'utf8', timeout: 7_000, maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, GH_PROMPT_DISABLED: '1' },
  });
}

function history(cwd) {
  const result = run('git', ['log', '-z', '--topo-order', '--format=%H%x00%cI%x00%(trailers:only,unfold)', 'HEAD'], cwd);
  if (result.status !== 0) throw new Error('Could not read Git history.');
  const fields = result.stdout.split('\0');
  fields.pop();
  const commits = [];
  for (let i = 0; i < fields.length; i += 3) {
    const [sha, date, block] = fields.slice(i, i + 3);
    if (!fullSha.test(sha)) throw new Error('Unexpected Git history format.');
    commits.push({ sha, date, trailers: parseTrailers(block) });
  }
  return commits;
}

function files(directory) {
  try {
    return readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isFile()).map((entry) => entry.name).sort();
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

function receipts(cwd, head, source) {
  const directory = join(cwd, 'evidence/receipts');
  return files(directory).filter((file) => file.endsWith('.json')).flatMap((file) => {
    let receipt;
    try {
      receipt = JSON.parse(readFileSync(join(directory, file), 'utf8').replace(/^\uFEFF/, ''));
    } catch {
      // An unreadable receipt is still listed with unknown fields.
    }
    const label = labelReceipt(receipt, head);
    if (label === labels.stale) return [];
    const name = clean(file.slice(0, -5)) + '.json';
    if (label === labels.repo) {
      return { task: unknown, sha: unknown, rows: [[label, 'Gate receipt ' + name + ' | commit and result: unknown']] };
    }
    const task = clean(receipt.task);
    const sha = receipt.gitSha.toLowerCase();
    const rows = [[label, 'Gate receipt ' + name + ' | task: ' + task + ' | commit: ' + sha +
      ' | mode: ' + clean(receipt.mode) + ' | dirty worktree: ' + clean(receipt.dirty) +
      ' | passed: ' + clean(receipt.passed)]];
    for (const command of Array.isArray(receipt.commands) ? receipt.commands : []) {
      rows.push([label, 'Gate step ' + clean(command?.name) + ' | exit code: ' + clean(command?.exitCode) +
        ' | passed: ' + clean(command?.passed)]);
    }
    return { task, sha, rows: rows.map(([kind, detail]) => [kind, detail, source]) };
  });
}

function githubApi(cwd, path) {
  const result = run('gh', ['api', '--hostname', 'github.com', '--paginate', '--slurp', path], cwd);
  if (result.status !== 0) return null;
  try {
    return JSON.parse(result.stdout);
  } catch {
    return null;
  }
}

export function githubRows(commits, repository, api) {
  const rows = new Map();
  if (!repository || !api('repos/' + repository)) return rows;
  const base = 'https://github.com/' + repository;
  const reviewCache = new Map();
  for (const { sha } of commits) {
    const metadata = [];
    const path = 'repos/' + repository + '/commits/' + sha;
    const pulls = api(path + '/pulls');
    const checks = api(path + '/check-runs');
    if (!pulls || !checks) metadata.push([labels.repo, 'Some GitHub metadata: unknown']);
    for (const pr of (pulls ?? []).flat().filter((pr) => Number.isSafeInteger(pr.number))
      .sort((a, b) => a.number - b.number)) {
      const url = base + '/pull/' + pr.number;
      metadata.push([labels.linked, 'PR #' + pr.number + ' | state: ' + clean(pr.state), url]);
      if (!reviewCache.has(pr.number)) {
        reviewCache.set(pr.number, api('repos/' + repository + '/pulls/' + pr.number + '/reviews'));
      }
      const reviews = reviewCache.get(pr.number);
      if (!reviews) metadata.push([labels.repo, 'PR #' + pr.number + ' reviews: unknown']);
      for (const review of (reviews ?? []).flat().filter((review) => Number.isSafeInteger(review.id))
        .sort((a, b) => a.id - b.id)) {
        metadata.push([labels.linked, 'PR #' + pr.number + ' review | state: ' + clean(review.state),
          url + '#pullrequestreview-' + review.id]);
      }
    }
    for (const check of (checks ?? []).flatMap((page) => page.check_runs)
      .filter((check) => Number.isSafeInteger(check?.id)).sort((a, b) => a.id - b.id)) {
      metadata.push([labels.linked, 'CI check ' + clean(check.name) + ' | status: ' + clean(check.status) +
        ' | conclusion: ' + clean(check.conclusion), base + '/commit/' + sha + '/checks?check_run_id=' + check.id]);
    }
    rows.set(sha, metadata);
  }
  return rows;
}

function csvCell(value) {
  const text = /^[=+\-@]/.test(value) ? "'" + value : value;
  return '"' + text.replaceAll('"', '""') + '"';
}

function markdown(rows) {
  return rows.map(([label, detail, url]) => '- **' + label + '** | ' +
    html(detail).replace(/[\\\x60*_~[\]!]/g, '\\$&') + (url ? ' [Source](' + url + ')' : '')).join('\n');
}

function html(value) {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function stageNotes(cwd) {
  const path = join(cwd, 'evidence/stages.md');
  let source;
  try {
    source = readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
  } catch (error) {
    if (error.code === 'ENOENT') return new Map();
    throw error;
  }
  return new Map(source.split(/^## /m).slice(1).map((section) => {
    const [stage, ...lines] = section.trim().split('\n');
    return [stage.toLowerCase(), lines.join('\n').trim()];
  }));
}

function renderNote(note) {
  const safe = html(note).replace(/\[([^\]\n]+)\]\((https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(?:commit\/[a-f0-9]{40}|pull\/\d+(?:#[\w-]+)?|actions\/runs\/\d+))\)/g,
    '<a href="$2">$1</a>');
  return '<p>' + safe + '</p>\n';
}

function staticSite(sections) {
  const style = 'body{font:1rem/1.6 system-ui,sans-serif;margin:2rem auto;padding:0 1rem;max-width:70rem;color:#172c3d;background:#f4f7fa}section{background:white;padding:.5rem 1.25rem;margin:1rem 0;border:1px solid #c8d6e0;border-radius:.5rem}li{margin:.4rem 0;overflow-wrap:anywhere}strong{color:#16556b}a{color:#094da3}';
  return '<!doctype html>\n<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>FormProof evidence</title><style>' + style +
    '</style><main><h1>FormProof evidence</h1>\n' + sections.map(([title, rows, note]) =>
    '<section><h2>' + html(title) + '</h2>' + (note ? renderNote(note) : '') + '<ul>\n' + rows.map(([label, detail, url]) =>
      '<li><strong>' + label + '</strong> | ' + (label === labels.linked && url ? '' : html(detail)) +
      (url ? ' <a href="' + html(url) + '">' + html(label === labels.linked ? detail : 'Source') + '</a>' : '') + '</li>').join('\n') +
    '\n</ul></section>').join('\n') + '\n</main></html>\n';
}

const trailer = (commit, key) => commit.trailers[key].value;

function stageName(commit) {
  const stage = trailer(commit, 'Stage');
  if (!validTrailerValue('Stage', stage) || stage.length > 64) return unknown;
  return stage;
}

export function buildEvidence(cwd = root) {
  const commits = history(cwd);
  const remote = run('git', ['remote', 'get-url', 'origin'], cwd).stdout?.trim();
  const repository = remote?.match(/^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?$/)?.[1];
  const head = commits[0].sha;
  const publicRepo = repository && clean(repository) === repository ? repository : null;
  const base = publicRepo ? 'https://github.com/' + publicRepo : null;
  const headUrl = base ? base + '/commit/' + head : undefined;
  const runId = process.env.GITHUB_RUN_ID;
  const receiptSource = base && process.env.GITHUB_REPOSITORY === publicRepo &&
    process.env.GITHUB_SHA === head && /^\d+$/.test(runId ?? '')
    ? base + '/actions/runs/' + runId : headUrl;
  const links = githubRows(commits, publicRepo, (path) => githubApi(cwd, path));
  const notes = stageNotes(cwd);
  const csv = [['Label', 'Commit SHA', 'Committed at', ...trailerKeys.flatMap((key) => [key, key + ' label'])]];
  const groups = new Map();
  const counts = new Map();
  for (const commit of commits) {
    const { sha, date, trailers } = commit;
    const stage = stageName(commit);
    // Share the stage file for case variants on case-insensitive filesystems.
    const groupKey = stage.toLowerCase();
    if (!groups.has(groupKey)) groups.set(groupKey, { stage, rows: [] });
    const { rows } = groups.get(groupKey);
    const commitUrl = base ? base + '/commit/' + sha : undefined;
    rows.push([labels.repo, 'Commit ' + sha + ' | committed: ' + date, commitUrl]);
    rows.push(...trailerKeys.map((key) => [trailers[key].label, key + ': ' + trailers[key].value, commitUrl]));
    rows.push(...(links.get(sha) ?? [[labels.repo, 'GitHub metadata: unknown']]));
    csv.push([labels.repo, sha, date, ...trailerKeys.flatMap((key) => [trailers[key].value, trailers[key].label])]);
    const dimensions = ['Codex-Model', 'Codex-Effort', 'Stage'].map((key) => trailers[key]);
    const key = JSON.stringify(dimensions);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const receipt of receipts(cwd, head, receiptSource)) {
    const matching = commits.filter((commit) => receipt.task !== unknown && trailer(commit, 'Task') === receipt.task);
    const exact = matching.find((commit) => commit.sha === receipt.sha);
    const stages = new Set(matching.map((commit) => stageName(commit).toLowerCase()));
    const key = exact ? stageName(exact).toLowerCase() : stages.size === 1 ? [...stages][0] : unknown;
    if (!groups.has(key)) groups.set(key, { stage: unknown, rows: [] });
    groups.get(key).rows.push(...receipt.rows);
  }
  const models = [...counts.keys()].sort().map((key) => {
    const dimensions = JSON.parse(key);
    const [model, effort, stage] = dimensions.map(({ value }) => value);
    const label = dimensions.some(({ label }) => label === labels.builder) ? labels.builder : labels.repo;
    return [label, 'Model: ' + model + ' | effort: ' + effort + ' | stage: ' + stage + ' | commits: ' + counts.get(key), headUrl];
  });
  const outputs = new Map();
  outputs.set('evidence/sessions.csv', csv.map((row) => row.map(csvCell).join(',')).join('\n') + '\n');
  outputs.set('evidence/models.md', '# Repository-observed | Commit counts by model, effort and stage\n\n' + markdown(models) + '\n');
  const pack = [
    ['Evidence index', 'README.md'], ['Stage summaries', 'stages.md'], ['Capability matrix', 'capabilities.md'],
    ['Model routing and bake-off', 'router.md'], ['Study results', 'study.md'], ['Failures and limitations', 'failures.md'],
    ['Author scorecard', 'scorecard.md'],
  ];
  const packRows = base ? pack.map(([title, file]) =>
    [labels.linked, title, base + '/blob/' + head + '/evidence/' + file]) : [];
  const sections = [
    ['Evidence pack', packRows, 'First-person stage narratives and author review are unknown.'],
    [labels.repo + ' | Commit counts by model, effort and stage', models],
  ];
  for (const key of [...groups.keys()].sort()) {
    const { stage, rows } = groups.get(key);
    const basename = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(key) ? '_' + key : key;
    const note = notes.get(key) ?? 'Stage narrative: unknown.';
    outputs.set('evidence/by-stage/' + basename + '.md', stageHeader + '\n\n' + note + '\n\n' + markdown(rows) + '\n');
    const label = stage === unknown ? labels.repo : labels.builder;
    sections.push([label + ' | Stage ' + stage, rows, note]);
  }
  outputs.set('evidence-site/evidence/index.html', staticSite(sections));
  outputs.set('evidence-site/.nojekyll', '');
  for (const [file, content] of outputs) {
    const target = join(cwd, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  for (const file of files(join(cwd, 'evidence/by-stage'))) {
    const path = 'evidence/by-stage/' + file;
    if (!outputs.has(path) && file.endsWith('.md') &&
      readFileSync(join(cwd, path), 'utf8').startsWith(stageHeader + '\n')) unlinkSync(join(cwd, path));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    buildEvidence();
    console.log('Built evidence/sessions.csv, evidence/models.md, evidence/by-stage/ and evidence-site/evidence/.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
