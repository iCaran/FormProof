import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from '../scripts/files.mjs';
import { importWorkbook } from '../apps/web/src/xlsx.ts';
import { collect, freeze, hash, inputs, read, save, sheets } from './collect.mjs';
import { parseCsvResponse } from './csv.mjs';

export const configs = [
  ['luna-high', 'gpt-6-luna', 'high'],
  ['sol-medium', 'gpt-6.2-sol', 'medium'],
  ['sol-high', 'gpt-6.2-sol', 'high'],
];
const built = join(root, 'apps/cli/dist/formproof.mjs');
const digest = file => hash(readFileSync(file));
const cached = (path, work) => {
  if (existsSync(path)) return JSON.parse(read(path));
  const result = work();
  save(path, result);
  return result;
};

export function score(dir, raw, rules, engine, cli) {
  const csv = parseCsvResponse(raw);
  for (const key of sheets) writeFileSync(join(dir, key), csv[key]);
  const workbook = join(dir, 'form.xlsx');
  execFileSync(process.platform === 'win32' ? 'python' : 'python3',
    ['-I', join(root, 'bench/xlsform.py'), dir], { timeout: 10000 });
  const sha = digest(workbook);
  return rules.map((rule, index) => {
    const proof = cached(join(dir, 'proof-' + (index + 1) + '.json'), () => {
      if (digest(cli) !== engine) throw Error('CLI changed');
      const run = spawnSync(process.execPath, [cli, 'prove', workbook, '--rule', rule],
        { encoding: 'utf8', timeout: 30000 });
      const report = JSON.parse(run.stdout);
      const code = { Verified: 0, Counterexample: 1, Unsupported: 2, Inconclusive: 2 }[report.verdict];
      if (code !== run.status) throw Error('Invalid CLI exit');
      return report;
    });
    const replay = proof.counterexample;
    if (!['Verified', 'Counterexample', 'Inconclusive', 'Unsupported'].includes(proof.verdict) ||
        proof.ruleText !== rule || proof.workbook.sha256 !== sha ||
        (proof.verdict === 'Counterexample' && (!replay?.engineVersion || !replay.answers ||
          replay.expectedVisible === replay.observedVisible || !replay.trace?.length)) ||
        (proof.verdict === 'Verified' && (!proof.match || !proof.complete))) throw Error('Invalid proof evidence');
    return proof;
  });
}

// A visibility proof cannot establish that every supplied choice is reachable.
export function unusedChoices({ survey, choices = [] }) {
  const lists = new Set(survey.slice(1).map(([type]) => /^select_one\s+(.+)$/u.exec(type)?.[1]));
  return choices.slice(1).flatMap(([list, name], i) =>
    lists.has(list) ? [] : ['choices!A' + (i + 2) + ' assigns ' + name + ' to unused list ' + JSON.stringify(list)]);
}

export async function run(base, policies, generate, limit, cli = built) {
  const engine = digest(cli);
  const rows = [];
  const summary = join(base, 'results.json');
  const previous = existsSync(summary) ? JSON.parse(read(summary)).length : 0;
  for (const [config, model, effort] of configs) for (const { id, prompt, rules } of policies) {
    if (rows.length >= limit) return rows;
    const dir = join(base, config, id);
    mkdirSync(dir, { recursive: true });
    const file = join(dir, 'response.json');
    const failed = join(dir, 'failure.json');
    const stamp = { config, model, effort, id, promptHash: hash(prompt), engine, freeze };
    const meta = cached(join(dir, 'meta.json'), () => stamp);
    if (JSON.stringify(meta) !== JSON.stringify(stamp)) throw Error('Study inputs changed');
    writeFileSync(join(dir, 'prompt.txt'), prompt);
    console.log(rows.length + 1, config, id, existsSync(failed) || existsSync(file) ? 'resume' : 'collect');
    let draft;
    if (existsSync(failed)) draft = JSON.parse(read(failed));
    else if (existsSync(file)) draft = JSON.parse(read(file));
    else {
      try { draft = await generate({ model, effort, prompt }, dir); }
      catch (error) {
        if (!existsSync(failed)) throw error;
        draft = JSON.parse(read(failed));
      }
    }
    const { raw, ...usage } = draft;
    let failure = existsSync(failed) ? 'Malformed CSV' : null;
    if (!failure) {
      try { parseCsvResponse(raw); }
      catch { failure = 'Malformed CSV'; }
    }
    if (failure) {
      rows.push({ ...stamp, ...usage, failure, sha: null, verdicts: [], notes: [], issues: [] });
    } else {
      const proofs = score(dir, raw, rules, engine, cli);
      const verdicts = proofs.map(p => p.verdict);
      const workbook = new File([readFileSync(join(dir, 'form.xlsx'))], 'form.xlsx');
      const notes = unusedChoices(await importWorkbook(workbook));
      const issues = [...new Set(proofs.flatMap(p => (p.issues ?? []).map(i => i.source + ' — ' + i.feature)))];
      rows.push({ ...stamp, ...usage, sha: proofs[0].workbook.sha256, verdicts, notes, issues });
    }
    if (rows.length >= previous) {
      writeFileSync(summary + '.part', '[\n' + rows.map(r => JSON.stringify(r)).join(',\n') + '\n]\n');
      renameSync(summary + '.part', summary);
    }
    console.log(usage.ms, 'ms', failure ?? rows.at(-1).verdicts.join(' '));
  }
  return rows;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mode = process.argv[2];
  if (mode && !['--pilot', '--offline'].includes(mode)) throw Error('Usage: node bench/run.mjs [--pilot|--offline]');
  const noGeneration = () => { throw Error('Missing saved draft in offline mode'); };
  await run(join(root, 'bench/results'), inputs(), mode === '--offline' ? noGeneration : collect, mode === '--pilot' ? 3 : 30);
}
