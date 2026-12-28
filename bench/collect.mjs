import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';
import { root } from '../scripts/files.mjs';
import { usage } from './usage.mjs';
import { parseCsvResponse } from './csv.mjs';

export const freeze = '08490a7cfcb8d35e56903746b32894d1e3cb03a1';
export const hash = (data) => createHash('sha256').update(data).digest('hex');
export const read = (path) => readFileSync(path, 'utf8');
export const save = (path, data) => {
  writeFileSync(path + '.part', JSON.stringify(data) + '\n');
  renameSync(path + '.part', path);
};

export function promptFor(policy, contract, hidden) {
  const prompt = policy + '\n' + contract;
  const normalize = (s) => s.toLowerCase().replace(/\s+/gu, ' ');
  const text = normalize(prompt);
  if (/rules\.txt|when .+? then .+? must be (?:visible|hidden)/u.test(text) ||
      hidden.some((rule) => text.includes(normalize(rule)))) throw Error('Hidden rule in generation input');
  return prompt;
}

export function inputs() {
  const frozen = (file) => {
    const path = join(root, file);
    if (!lstatSync(path).isFile() || realpathSync(path) !== path) throw Error('Linked study input: ' + file);
    return read(path);
  };
  const contract = frozen('bench/output-contract.md');
  const ids = readdirSync(join(root, 'bench/policies')).sort();
  if (ids.length !== 10 || ids.some(id => !/^p\d\d-[a-z-]+$/u.test(id))) throw Error('Unexpected policies');
  const policies = ids.map(id => ({ id, policy: frozen('bench/policies/' + id + '/policy.md'),
    rules: frozen('bench/policies/' + id + '/rules.txt').trimEnd().split('\n') }));
  const hidden = policies.flatMap(p => p.rules);
  const data = policies.map(({ id, policy, rules }) => ({ id, rules, prompt: promptFor(policy, contract, hidden) }))
    .sort((a, b) => hash('Z1:20261228:' + a.id).localeCompare(hash('Z1:20261228:' + b.id)));
  // Pin the exact prompts and scoring order even in shallow CI checkouts.
  if (hash(JSON.stringify(data)) !== '444f08709732485132f860724a59b869ea8815bb46e2a5f133fbaf46151a11a2')
    throw Error('Inputs differ from ' + freeze);
  return data;
}

export const sheets = ['survey.csv', 'choices.csv', 'settings.csv'];
const schema = { type: 'object', additionalProperties: false, required: sheets,
  properties: Object.fromEntries(sheets.map(name => [name, { type: 'string' }])) };

export async function collect({ model, effort, prompt }, dir, { spawnProcess = spawnSync, readUsage = usage } = {}) {
  if (existsSync(join(dir, 'failure.json'))) throw Error('Collection already failed');
  if (existsSync(join(dir, 'response.json'))) throw Error('Draft already collected');
  const cwd = mkdtempSync(join(tmpdir(), 'fp-draft-'));
  const rel = relative(realpathSync(root), realpathSync(cwd));
  if (!isAbsolute(rel) && !/^\.\.([\\/]|$)/u.test(rel)) throw Error('Generator must run outside checkout');
  const schemaPath = join(cwd, 'csv.json');
  save(schemaPath, schema);
  const args = ['exec', '--ignore-user-config', '--ephemeral', '--skip-git-repo-check', '--no-read-memories',
    '--no-subagents', '--web-search', 'disabled', '--sandbox', 'read-only', '--model', model, '--effort', effort,
    ...['shell_tool', 'unified_exec', 'plugins', 'apps', 'hooks', 'browser_use', 'computer_use']
      .flatMap(feature => ['--disable', feature]), '--output-schema', schemaPath, '--json', '-'];
  const before = await readUsage(cwd);
  const started = new Date().toISOString();
  const t = performance.now();
  const run = spawnProcess('codex', args, { cwd, input: prompt, encoding: 'utf8', windowsHide: true, timeout: 240000 });
  const ms = Math.round(performance.now() - t);
  unlinkSync(schemaPath);
  rmdirSync(cwd);
  if (run.error) throw run.error;
  const events = run.stdout.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  if (run.status !== 0) throw Error('Codex failed with status ' + run.status);
  const items = events.filter(e => e.type === 'item.completed').map(e => e.item);
  if (items.some(i => !['agent_message', 'reasoning'].includes(i.type))) throw Error('Unexpected generator tool use');
  const raw = items.findLast(i => i.type === 'agent_message')?.text;
  if (typeof raw !== 'string') throw Error('Missing output');
  const { input_tokens, cached_input_tokens, output_tokens } = events.find(e => e.type === 'turn.completed').usage;
  const record = { started, ms, before, input_tokens, cached_input_tokens, output_tokens, raw };
  try {
    parseCsvResponse(raw);
  } catch (error) {
    const failure = { ...record, failure: 'Malformed CSV' };
    const path = join(dir, 'failure.json');
    save(path, failure);
    failure.after = await readUsage(tmpdir());
    save(path, failure);
    throw error;
  }
  save(join(dir, 'response.json'), record);
  record.after = await readUsage(tmpdir());
  save(join(dir, 'response.json'), record);
  return record;
}
