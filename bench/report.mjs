import { join } from 'node:path';
import { root } from '../scripts/files.mjs';
import { freeze, hash, inputs, read } from './collect.mjs';
import { configs } from './run.mjs';

const names = ['Luna High', 'Sol Medium', 'Sol High'];
const kinds = ['Verified', 'Counterexample', 'Inconclusive', 'Unsupported'];
const count = (row, kind) => row.verdicts.filter(v => v === kind).length;
const passes = row => row.verdicts.every(v => v === 'Verified');
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function afterParserFix(firstPass, rescored) {
  if (rescored.length !== firstPass.length || rescored.some(({ config, id, sha, verdicts }, index) => {
    const original = firstPass[index];
    return config !== original.config || id !== original.id || sha !== original.sha ||
      verdicts.length !== original.verdicts.length || verdicts.some(verdict => !kinds.includes(verdict));
  })) throw Error('Invalid re-proof results');

  const checks = rescored.flatMap(row => row.verdicts);
  const settings = configs.map(([key], index) => {
    const group = rescored.filter(row => row.config === key);
    const verified = group.reduce((sum, row) => sum + count(row, 'Verified'), 0);
    const total = group.reduce((sum, row) => sum + row.verdicts.length, 0);
    return `<tr><th scope="row">${names[index]}</th><td>${group.filter(passes).length} / ${group.length}</td>
      <td>${verified} / ${total}</td></tr>`;
  });
  return `<section class="panel" aria-labelledby="parser-fix-heading">
    <h2 id="parser-fix-heading">After the parser fix</h2>
    <p>FormProof rechecked the same saved workbooks and visibility rules offline.</p>
    <div class="totals">${kinds.map(k => `<span>${checks.filter(v => v === k).length} ${k}</span>`).join('')}</div>
    <table><thead><tr><th scope="col">Setting</th><th scope="col">Forms passed</th><th scope="col">Checks verified</th></tr></thead>
    <tbody>${settings.join('')}</tbody></table></section>`;
}

export function report(rows = JSON.parse(read(join(root, 'bench/results/results.json'))), rescored) {
  const policies = inputs().sort((a, b) => a.id.localeCompare(b.id));
  const cells = new Map();
  for (const row of rows) {
    const p = policies.find(p => p.id === row.id);
    const key = row.config + '/' + row.id;
    if (!p || cells.has(key) || row.freeze !== freeze || row.promptHash !== hash(p.prompt) ||
        !configs.some(([c, m, e]) => row.config === c && row.model === m && row.effort === e) ||
        row.verdicts.length !== p.rules.length || row.verdicts.some(v => !kinds.includes(v)) ||
        !Number.isSafeInteger(row.ms) || row.ms < 0) throw Error('Invalid study cell');
    cells.set(key, row);
  }
  const checks = rows.flatMap(r => r.verdicts);
  const groups = configs.map(([key]) => rows.filter(r => r.config === key));
  const cards = groups.map((group, i) => {
    const n = group.length, ok = group.filter(passes).length;
    const violations = group.filter(row => count(row, 'Counterexample')).length;
    const unsupported = group.filter(row => count(row, 'Unsupported')).length;
    const seconds = group.reduce((sum, r) => sum + r.ms, 0) / 1000;
    return `<section class="panel"><h2>${names[i]}</h2><b>${ok} / ${n}</b> passed every rule
      <svg aria-hidden="true" viewBox="0 0 100 3"><rect width="100" height="3" fill="#dae2ef"/>
      <rect width="${100 * ok / (n || 1)}" height="3" fill="#214fc2"/></svg>
      <p>${violations} with counterexamples${n ? ' (' + Math.round(violations * 100 / n) + '%)' : ''}</p>
      <p>${unsupported} with unsupported rules</p><small>${seconds.toFixed(1)} s total generation time</small></section>`;
  }).join('');
  const findings = rows.flatMap(row => {
    const name = names[configs.findIndex(([key]) => key === row.config)];
    const label = escape(name + ' ' + row.id.slice(0, 3).toUpperCase());
    return [...row.notes, ...row.issues].map(note => `<li><b>${label}</b> ${escape(note)}</li>`);
  });
  const grid = policies.map(p => {
    const title = escape(p.id.slice(0, 3).toUpperCase() + ' ' + p.prompt.split('\n')[0].slice(2));
    const columns = configs.map(([key]) => {
      const row = cells.get(key + '/' + p.id);
      if (!row) return '<td>Pending</td>';
      const status = kinds.slice(1).find(k => count(row, k)) ?? 'Verified';
      return `<td><span class="${status}">${count(row, 'Verified')} / ${p.rules.length}</span>${passes(row) ? '' : '<small>' + status + '</small>'}</td>`;
    });
    return `<tr><th scope="row">${title}</th>${columns.join('')}</tr>`;
  });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'">
    <title>AI forms study | FormProof</title><link rel="stylesheet" href="style.css"></head>
    <body class="study"><header class="masthead"><div class="wrap"><span class="brand"><span aria-hidden="true">◇</span> FormProof</span>
    <a href="index.html">Counterexample Lab</a></div></header><main>
    <strong>AI FORMS STUDY &nbsp; / &nbsp; PILOT</strong>
    <h1>${rows.filter(passes).length} of ${rows.length} forms passed every visibility rule</h1>
    <p class="intro">One first draft per policy and setting. Each model saw the written policy and CSV contract. FormProof checked the hidden rules afterward.</p>
    <div class="settings">${cards}</div>
    <section class="panel"><h2>Verified rules by policy</h2>
    <div class="totals">${kinds.map(k => `<span>${checks.filter(v => v === k).length} ${k}</span>`).join('')}</div>
    <table><thead><tr><th scope="col">Policy</th>${names.map(n => '<th scope="col">' + n + '</th>').join('')}</tr></thead>
    <tbody>${grid.join('')}</tbody></table></section>
    ${findings.length ? '<section class="panel"><h2>Choice and syntax findings</h2><ul>' + findings.join('') + '</ul><p>Unused choices can go undetected by visibility rules. An unsupported expression prevents a proof.</p></section>' : ''}
    ${rescored ? afterParserFix(rows, rescored) : ''}
    <footer>Each fraction counts Verified rules out of all checks for that draft. Unsupported and Inconclusive leave the policy unresolved.
    This small sample tests visibility logic and cannot establish a model ranking.</footer></main></body></html>`;
}
