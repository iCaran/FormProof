import type { Request, Snapshot } from './analysis.worker.ts';

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, value = '', style = '') => {
  const node = document.createElement(tag);
  node.textContent = value;
  if (style) node.className = style;
  return node;
};
const action = (label: string, run: () => void, style = '') => {
  const button = el('button', label, style);
  button.onclick = run;
  return button;
};
const rule = get<HTMLInputElement>('rule'), file = get<HTMLInputElement>('file');
const check = get<HTMLButtonElement>('check'), cancel = get<HTMLButtonElement>('cancel');
const dialog = document.querySelector('dialog')!, body = get('dialog-body');
const title = get('dialog-title');
const tabs = [...document.querySelectorAll<HTMLButtonElement>('.tabs button')];
const issues = get<HTMLButtonElement>('issues');
let snapshot: Snapshot | undefined, active: Worker | undefined, timer: number, revision = false;

function pane(id: string) {
  document.querySelector<HTMLElement>('.workspace')!.dataset.pane = id;
  for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.getAttribute('aria-controls') === id));
}
for (const tab of tabs) tab.onclick = () => pane(tab.getAttribute('aria-controls')!);

function modal(heading: string, ...contents: HTMLElement[]) {
  title.textContent = heading;
  body.replaceChildren(...contents);
  if (!dialog.open) dialog.showModal();
}
get('close').onclick = () => dialog.close();
dialog.onclose = () => { if (!dialog.open) body.replaceChildren(); };
get('theme').onclick = () => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  get('theme').setAttribute('aria-pressed', String(dark));
};
const shapes = { Verified: '●', Counterexample: '◆', Inconclusive: '▲', Unsupported: '■' };
function chip(verdict: keyof typeof shapes) {
  const node = el('span', '', `chip ${verdict}`), shape = el('span', shapes[verdict]);
  shape.setAttribute('aria-hidden', 'true');
  node.append(shape, verdict);
  return node;
}

function replayLabel(engines: readonly string[]) {
  return `Replay engines · ${engines.join(', ') || 'None'}`;
}
function scope() {
  const { scope: names = [], issues: exclusions = [], profiles = 0, budget = 100_000, result } = snapshot ?? {};
  const visited = result && 'visited' in result ? result.visited : 0;
  get('scope').textContent = `${result ? names.length : '—'} fields · ${exclusions.length} exclusions · ${profiles} profiles · ${visited.toLocaleString()}/${budget.toLocaleString()} nodes`;
  issues.hidden = !exclusions.length;
  issues.onclick = () => modal('Scope exclusions', ...exclusions.map(({ feature, source }) => el('p', `${source} · ${feature}`, 'why')));
}
function controls() {
  rule.disabled = !snapshot || Boolean(active);
  check.disabled = rule.disabled || !rule.value.trim();
  cancel.disabled = !active;
}
function layout() {
  const outline = get('outline'), graph = get('graph');
  outline.replaceChildren(el('p', snapshot ? 'Fields in worksheet order' : 'Open a workbook to inspect its fields.', 'quiet'));
  graph.replaceChildren(el('p', snapshot ? 'Dependencies and workbook expressions' : 'Field dependencies appear here.', 'quiet'));
  for (const field of snapshot?.fields ?? []) {
    const row = el('div', '', 'field');
    row.id = `row-${field.name}`;
    row.tabIndex = -1;
    row.style.marginInlineStart = `${Math.min(field.parents.length, 4) * 12}px`;
    row.append(el('strong', field.label), el('small', `${field.name} · ${field.kind} · ${field.source}`));
    outline.append(row);
    for (const from of field.dependencies) graph.append(el('span', `${from} → ${field.name}`, 'graph-edge'));
    const node = el('div', '', 'graph-node');
    node.append(el('strong', field.label));
    for (const { source, text } of field.cells.filter(({ text }) => text)) node.append(el('code', `${source}  ${text}`));
    if (!field.cells.some(({ text }) => text)) node.append(el('small', 'No local conditions'));
    graph.append(node);
  }
  get('file-name').textContent = snapshot?.book.name ?? 'No workbook open';
  scope(); controls();
}

const reasons = {
  budget_exhausted: 'The search reached its node budget.', incomplete_domain: 'An integer domain has no complete bounds.',
  no_matching_applicant: 'No legal applicant matched this policy.', replay_unavailable: 'The replay evaluator was unavailable.',
  replay_rejected: 'The replay evaluator rejected the applicant.', replay_disagreement: 'The two evaluators disagreed.',
  replay_timeout: 'Replay reached its time limit.', replay_error: 'Replay could not finish.',
};
function inconclusiveExplanation(result: Extract<NonNullable<Snapshot['result']>, { verdict: 'Inconclusive' }>) {
  if (!result.missingBounds?.length) {
    return `${reasons[result.reason]} ${[...(result.fields ?? []), ...result.sources].join(' · ')}`;
  }
  const details = result.missingBounds.map(({ field, missingBound }) =>
    `${field} is missing ${missingBound === 'both' ? 'both bounds' : `its ${missingBound} bound`}.`);
  return [...details, ...result.sources].join(' · ');
}
function findings(message = '') {
  const result = snapshot?.result, target = snapshot?.fields.find(({ name }) => name === snapshot?.target);
  get('status').textContent = message || (result ? `${result.verdict} · ${target?.label ?? 'visibility policy'}` :
    snapshot?.unconfirmedRule ? 'A policy field changed. Confirm the policy again to check this revision.' :
      snapshot ? 'Enter and confirm a visibility policy to check it.' : 'Upload a workbook or run the demo.');
  const output = get('finding');
  output.replaceChildren();
  if (!result || !snapshot) return;
  const card = el('div', '', 'finding-card');
  card.append(chip(result.verdict), el('p', replayLabel(result.replayEngines), 'quiet'));
  const commands = el('div', '', 'control-row');
  if (result.verdict === 'Counterexample') {
    const { answers, expectedVisible, observedVisible, trace } = result.counterexample;
    const lastGate = trace.find(({ field, result }) => field === snapshot?.target && result !== true);
    card.append(el('p', 'Applicant answers'), el('strong', Object.entries(answers).map(([key, value]) => `${key} = ${value}`).join(' · ') || 'Applicant with blank answers'),
      el('p', `Expected ${expectedVisible ? 'visible' : 'hidden'} · observed ${observedVisible ? 'visible' : 'hidden'}`));
    if (lastGate) card.append(el('small', lastGate.source));
    commands.append(action('Open replay →', () => replay(snapshot!, 0), 'primary'));
  } else {
    const explanation = result.verdict === 'Verified' ? 'All permitted applicant profiles matching this policy meet its visibility requirement.' :
      result.verdict === 'Inconclusive' ? inconclusiveExplanation(result) :
      result.issues.map(({ source, feature }) => `${source} · ${feature}`).join('\n');
    card.append(el('p', explanation));
  }
  if (result.verdict !== 'Verified' || snapshot.changes.length || snapshot.prior) {
    commands.append(action('View repair', () => viewRepair(snapshot!)));
  }
  output.append(card, commands);
}

function replay(current: Snapshot, step: number) {
  if (current.result?.verdict !== 'Counterexample') return;
  const example = current.result.counterexample, answers = Object.entries(example.answers);
  const grid = el('div', '', 'replay-grid'), form = el('section'), why = el('section');
  const progress = el('p', `${step} of ${answers.length} answers filled`, 'quiet');
  progress.setAttribute('role', 'status');
  form.append(el('h3', 'Applicant form'), progress);
  for (const [name, value] of answers.slice(0, step)) {
    const label = el('label', current.fields.find((field) => field.name === name)?.label ?? name);
    const input = el('input'); input.readOnly = true; input.value = String(value); label.append(input); form.append(label);
  }
  why.append(el('h3', 'Why'));
  if (step === answers.length) {
    const target = current.fields.find(({ name }) => name === current.target);
    if (target) form.append(el('p', `${target.label} · ${example.observedVisible ? 'visible' : 'hidden'}`, 'why'));
  }
  const answered = new Set(answers.slice(0, step).map(([name]) => name));
  for (const entry of example.trace.filter(({ expression, result }) => expression || result === null)) {
    const field = current.fields.find(({ name }) => name === entry.field);
    const ready = field && field.dependencies.every((name) => answered.has(name)) &&
      (entry.source !== field.cells[1].source || answered.has(entry.field));
    if (step === answers.length || ready) {
      const line = el('div', '', 'why'), link = action(entry.source, () => {
        dialog.close(); pane('outline-pane'); get(`row-${entry.field}`).focus();
      });
      line.append(el('code', `${entry.expression || 'Parent relevance'} → ${entry.result === null ? 'skipped' : entry.result}`), link);
      why.append(line);
    }
  }
  if (step === answers.length) why.append(el('small', replayLabel(current.result.replayEngines)));
  else if (why.childElementCount === 1) why.append(el('p', 'Fill the applicant’s answers to see the evaluation.', 'quiet'));
  const actions = el('div', '', 'control-row');
  const next = action('Fill next answer', () => replay(current, step + 1), 'primary');
  const end = action('View repair', () => viewRepair(current));
  if (step) actions.append(action('Previous answer', () => replay(current, step - 1)));
  actions.append(step < answers.length ? next : end);
  grid.append(form, why);
  const advancing = dialog.open;
  modal('Counterexample replay', el('p', current.rule), grid, actions);
  if (advancing) (step < answers.length ? next : end).focus();
}

function viewRepair(current: Snapshot) {
  if (!current.repairs && current.rule && current.result?.verdict !== 'Verified') {
    if (dialog.open) dialog.close();
    run({ book: current.book, rule: current.rule, suggest: true }, 'Searching and verifying repairs…', true);
  } else repair(current);
}

function repair(current: Snapshot) {
  const actions = el('div', '', 'control-row'), explanation = el('p', current.prior ??
    (current.changes.length ? 'Expressions changed in this revision.' : 'Open a revised XLSX to compare changed cells and rerun this policy.'));
  const contents: HTMLElement[] = [explanation];
  if (current.result && (current.changes.length || current.prior)) {
    const badge = el('p', 'Re-verification '); badge.append(chip(current.result.verdict));
    contents.unshift(badge, el('small', replayLabel(current.result.replayEngines)));
  }
  if (current.priorReplayEngine) contents.push(el('small', `Previous applicant replay · ${current.priorReplayEngine}`));
  for (const { before, after } of current.changes) {
    const diff = el('div', '', 'diff');
    diff.append(el('small', before?.source === after?.source ? before?.source : `${before?.source ?? 'Added'} → ${after?.source ?? 'Removed'}`),
      el('del', `− ${before?.text || '(blank)'}`), el('ins', `+ ${after?.text || '(blank)'}`)); contents.push(diff);
  }
  const proposals = current.repairs?.candidates.slice(0, current.book.demo ? 1 : 3) ?? [];
  if (current.repairs && !proposals.length) contents.push(el('p', current.repairs.budgetExhausted ?
    'The search limit was reached before a repair passed re-verification.' : 'No repair passed re-verification.'));
  for (const { edits, receipt } of proposals) {
    const card = el('div', '', 'diff');
    for (const { source, before, after } of edits) card.append(el('small', source), el('del', `− ${before || '(blank)'}`), el('ins', `+ ${after || '(blank)'}`));
    for (const { after } of receipt.checks) card.append(el('small',
      `Re-verification receipt · ${after.verdict} · ${'visited' in after ? after.visited : 0} search nodes · ${replayLabel(after.replayEngines)}`));
    contents.push(card);
  }
  if (current.book.demo && proposals[0]) {
    actions.append(action('Apply to demo copy & re-verify', () => {
      dialog.close(); run({ book: current.book, rule: current.rule, repair: proposals[0].edits, applicant: witness() }, 'Re-verifying the demo copy…', true);
    }, 'primary'));
  }
  if (current.book.demo === 'Scholarship' && current.changes.length === 1 &&
      current.changes[0].after?.text === '${age} >= 18' && current.book.form.survey[2]?.[3] === '${age} >= 18') {
    const link = el('a', 'Download revised copy', 'button'); link.href = 'scholarship-revised.xlsx'; link.download = current.book.name;
    actions.append(link);
  }
  actions.append(action('Upload revised XLSX', () => { revision = true; file.click(); }));
  modal('Repair & re-verification', ...contents, actions);
  actions.querySelector('button')?.focus();
}

function witness() { return snapshot?.result?.verdict === 'Counterexample' ? snapshot.result.counterexample.answers : undefined; }
function stop() { active?.terminate(); active = undefined; clearTimeout(timer); controls(); }
function run(request: Request, message: string, review = false) {
  const trigger = document.activeElement;
  const comparison = request.suggest && snapshot && {
    changes: snapshot.changes, prior: snapshot.prior, priorReplayEngine: snapshot.priorReplayEngine,
    priorWorkbookSha256: snapshot.priorWorkbookSha256,
  };
  stop();
  const worker = new Worker(new URL('./analysis.worker.js', import.meta.url), { type: 'module' });
  active = worker;
  if (request.file || request.demo) { snapshot = undefined; rule.value = ''; }
  else if (snapshot) snapshot = { ...snapshot, result: undefined, profiles: 0, changes: [], prior: undefined,
    priorReplayEngine: undefined, priorWorkbookSha256: undefined };
  layout(); pane('findings-pane'); findings(message);
  const finish = (data: { snapshot?: Snapshot; error?: string }) => {
    if (active !== worker) return;
    stop();
    if (data.snapshot) {
      snapshot = { ...data.snapshot, ...comparison };
      rule.value = snapshot.rule ?? snapshot.unconfirmedRule ?? '';
    }
    layout(); findings(data.error);
    if (review && data.snapshot && snapshot && !snapshot.unconfirmedRule) repair(snapshot);
    else if (document.activeElement === document.body && trigger instanceof HTMLElement) trigger.focus();
  };
  worker.onmessage = ({ data }) => finish(data);
  worker.onerror = () => finish({ error: 'The analysis worker could not finish.' });
  timer = window.setTimeout(() => finish({ error: 'The worker reached its time limit. Run a new check to try again.' }), 10_000);
  worker.postMessage(request);
}

get('upload').onclick = () => { revision = false; file.click(); };
file.onchange = () => {
  const selected = file.files?.[0]; file.value = '';
  if (!selected) return;
  if (dialog.open) dialog.close();
  const compare = revision; revision = false;
  run({ file: selected, ...(compare && { previous: snapshot?.book, rule: snapshot?.rule, applicant: witness() }) }, 'Reading workbook…', compare);
};
get('demo').onclick = () => run({ demo: 'Scholarship' }, 'Checking scholarship demo…');
for (const button of get('samples').querySelectorAll<HTMLButtonElement>('button')) button.onclick = () => {
  get<HTMLDetailsElement>('samples').open = false;
  get('samples').querySelector('summary')?.focus();
  run({ demo: button.textContent as Request['demo'] }, 'Checking demo…');
};
rule.oninput = () => {
  if (snapshot) snapshot = { ...snapshot, result: undefined, profiles: 0, rule: undefined, unconfirmedRule: undefined,
    changes: [], prior: undefined, priorReplayEngine: undefined, priorWorkbookSha256: undefined };
  scope(); controls(); findings();
};
rule.onkeydown = (event) => { if (event.key === 'Enter' && !check.disabled) check.click(); };
check.onclick = () => run({ book: snapshot?.book, rule: rule.value.trim() }, 'Checking policy…');
cancel.onclick = () => { stop(); findings('Check cancelled.'); (check.disabled ? get('demo') : check).focus(); };
layout(); findings();
