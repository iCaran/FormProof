import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { root } from '../scripts/files.mjs';
import { inputs, read } from './collect.mjs';
import { configs, run } from './run.mjs';

const results = join(root, 'bench/results');
const firstPass = JSON.parse(read(join(results, 'results.json')));
const policies = inputs();
const base = mkdtempSync(join(tmpdir(), 'fp-reproof-'));
const missingDraft = () => { throw Error('Missing saved response for offline re-proof'); };
const summary = join(results, 'after-parser-fix.json');

try {
  for (const [config] of configs) for (const { id } of policies) {
    const target = join(base, config, id);
    mkdirSync(target, { recursive: true });
    copyFileSync(join(results, config, id, 'response.json'), join(target, 'response.json'));
  }
  const rescored = await run(base, policies, missingDraft, configs.length * policies.length);
  if (rescored.length !== firstPass.length || rescored.some(({ config, id, sha, promptHash, verdicts }, index) => {
    const original = firstPass[index];
    return config !== original.config || id !== original.id || sha !== original.sha ||
      promptHash !== original.promptHash || verdicts.length !== original.verdicts.length;
  })) throw Error('Re-proof inputs differ from the original study');

  const rows = rescored.map(({ config, id, sha, verdicts }) => ({ config, id, sha, verdicts }));
  writeFileSync(summary + '.part', '[\n' + rows.map(row => JSON.stringify(row)).join(',\n') + '\n]\n');
  renameSync(summary + '.part', summary);
  console.log('Re-proved ' + rows.length + ' saved drafts and ' +
    rows.reduce((total, row) => total + row.verdicts.length, 0) + ' rules offline');
} finally {
  rmSync(base, { recursive: true, force: true });
}
