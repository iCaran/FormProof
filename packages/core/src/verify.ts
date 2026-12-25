import { Empty, Inactive, maxInteger, type Answer } from './expression.ts';
import { acceptsAnswer, isVisible, type Applicant, type FormModel, type FormNode, type Issue } from './model.ts';
import { analyzeRule, matchesRule, type ConfirmedRule } from './subset.ts';
import { replayCandidate, replayVersion } from './replay.ts';

type Answers = Readonly<Record<string, number | string>>;
export type SearchLimits = { maxNodes?: number } & ({ maxTimeMs: number; now: () => number } | { maxTimeMs?: never });
/** The adapter should stop its work when the verifier aborts its signal. */
type Replay = (answers: Answers, signal: AbortSignal) => Promise<{
  legal: boolean; matches: boolean; visible: boolean; answers: Answers; engineVersion: string;
}>;
/** Wake asynchronously after a delay and return a function that cancels the wakeup. */
type ScheduleDeadline = (delayMs: number, wake: () => void) => () => void;
type Reason = 'budget_exhausted' | 'incomplete_domain' | 'no_matching_applicant' |
  'replay_unavailable' | 'replay_rejected' | 'replay_disagreement' | 'replay_timeout' | 'replay_error';
type MissingIntegerBound = { field: string; missingBound: 'lower' | 'upper' | 'both' };
type TraceStep = { field: string; source: string; expression: string; result: boolean | null };
export type RuleVerdict = { replayEngines: readonly string[] } & (
  | { verdict: 'Unsupported'; issues: readonly Issue[] }
  | { verdict: 'Inconclusive'; reason: Reason; visited: number; sources: string[]; fields?: string[];
      missingBounds?: MissingIntegerBound[] }
  | { verdict: 'Verified'; complete: true; visited: number; match: Answers }
  | { verdict: 'Counterexample'; visited: number; counterexample: {
      answers: Answers; trace: TraceStep[]; expectedVisible: boolean; observedVisible: boolean; engineVersion: string;
    } });
type Scope = Extract<ReturnType<typeof analyzeRule>, { supported: true }>;

function searchBudget(limits: SearchLimits) {
  const cap = limits.maxNodes ?? 100_000;
  const start = limits.maxTimeMs === undefined ? undefined : limits.now();
  if (!Number.isSafeInteger(cap) || cap < 0 ||
      (limits.maxTimeMs !== undefined && (!Number.isFinite(limits.maxTimeMs) || limits.maxTimeMs < 0 ||
        !Number.isFinite(start)))) throw new RangeError('Invalid search budget');
  const budget = {
    visited: 0,
    stopped: false,
    remainingTime() {
      if (limits.maxTimeMs === undefined) return undefined;
      const elapsed = limits.now() - start!;
      return elapsed >= 0 ? Math.max(0, limits.maxTimeMs - elapsed) : 0;
    },
    expired() {
      if (budget.remainingTime() === 0) budget.stopped = true;
      return budget.stopped;
    },
    take() {
      if (budget.visited === cap || budget.expired()) {
        budget.stopped = true;
        return false;
      }
      budget.visited++;
      return true;
    },
  };
  return budget;
}

function* answerChoices(visible: boolean, node: FormNode, scope: Scope): Generator<Answer> {
  if (!visible || node.domain.kind === 'group') { yield Inactive; return; }
  if (!node.required) yield Empty;
  if (scope.fixedBlank.has(node.name)) return;
  if (node.domain.kind === 'select_one') yield* node.domain.codes;
  if (node.domain.kind !== 'integer') return;
  const classes = scope.integerClasses.get(node.name);
  if (classes) {
    for (const { representative } of classes) yield representative;
    return;
  }
  const probes = new Set([0]);
  for (const c of scope.constants.get(node.name)!) { probes.add(c - 1).add(c).add(c + 1); }
  const { lower = -maxInteger, upper = maxInteger } = node.domain.bounds;
  yield* [...probes].filter((n) => n >= Math.max(lower, -maxInteger) && n <= Math.min(upper, maxInteger)).sort((a, b) => a - b);
}

function walk(model: FormModel, scope: Scope, names: readonly string[], budget: ReturnType<typeof searchBudget>,
  visit: (applicant: Applicant) => boolean,
  observe?: (node: FormNode, visible: boolean, answered: boolean, open: boolean, prefix: Applicant) => void) {
  const applicant = { answers: new Map<string, Answer>(), visibility: new Map<string, boolean>() };
  const incomplete = new Set<string>();
  const enter = (index: number) => {
    const node = model.nodes.get(names[index])!;
    const visible = isVisible(node, applicant, scope.alwaysVisibleGroups);
    const open = visible && scope.integerClasses.has(node.name) && !scope.integerClasses.get(node.name);
    if (open) incomplete.add(node.name);
    applicant.visibility.set(node.name, visible);
    return { node, visible, open, answered: false, options: answerChoices(visible, node, scope) };
  };
  if (!budget.take()) return incomplete;
  if (!names.length) { visit(applicant); return incomplete; }
  const stack = [enter(0)];
  while (stack.length && !budget.expired()) {
    const frame = stack.at(-1)!;
    const { node } = frame;
    const choice = frame.options.next();
    if (choice.done) {
      applicant.answers.delete(node.name);
      applicant.visibility.delete(node.name);
      observe?.(node, frame.visible, frame.answered, frame.open, applicant);
      stack.pop();
      continue;
    }
    if (!budget.take()) break;
    const answer = choice.value;
    if (node.domain.kind !== 'group') applicant.answers.set(node.name, answer);
    if (!acceptsAnswer(node, answer, applicant.answers)) continue;
    if (typeof answer !== 'symbol') frame.answered = true;
    if (stack.length < names.length) stack.push(enter(stack.length));
    else if (visit(applicant)) break;
  }
  return incomplete;
}

function evidence(model: FormModel, applicant: Applicant) {
  const answers: [string, number | string][] = [];
  const trace: TraceStep[] = [];
  for (const [name, node] of model.nodes) {
    const visible = applicant.visibility.get(name);
    if (visible === undefined) continue;
    const raw = applicant.answers.get(name);
    const answer = typeof raw === 'symbol' ? undefined : raw;
    if (answer !== undefined) answers.push([name, answer]);
    const { source, text: expression } = node.relevant.cell;
    const result = node.parent && !applicant.visibility.get(node.parent.name) ? null : visible;
    trace.push({ field: name, source, expression, result });
    if (answer !== undefined && node.constraint.cell.text.trim()) {
      trace.push({ field: name, source: node.constraint.cell.source, expression: node.constraint.cell.text, result: true });
    }
  }
  return { answers: Object.freeze(Object.fromEntries(answers)), trace };
}

async function replayWithDeadline(replay: Replay, answers: Answers, remainingTime: () => number | undefined,
  remainingMs: number | undefined, scheduleDeadline: ScheduleDeadline | undefined) {
  const controller = new AbortController();
  if (remainingMs === undefined || !scheduleDeadline) return replay(answers, controller.signal);

  let cancel: (() => void) | undefined;
  const deadline = new Promise<never>((_, reject) => {
    const wake = () => {
      try {
        const remaining = remainingTime()!;
        if (remaining > 0) {
          cancel = scheduleDeadline(remaining, wake);
          return;
        }
        const error = new Error('Replay deadline expired');
        error.name = 'TimeoutError';
        reject(error);
        controller.abort(error);
      } catch (error) {
        reject(error);
        controller.abort(error);
      }
    };
    cancel = scheduleDeadline(remainingMs, wake);
  });
  try {
    return await Promise.race([replay(answers, controller.signal), deadline]);
  } finally {
    cancel?.();
  }
}

/** Check a policy. Only an independent replay can promote a search witness to Counterexample.
 * A timed external replay needs a host scheduler to interrupt pending work. The clock is also checked after replay.
 */
export async function verifyRule(model: FormModel, rule: ConfirmedRule,
  options: SearchLimits & { replay?: Replay; onProfile?: () => void; scheduleDeadline?: ScheduleDeadline } = {}): Promise<RuleVerdict> {
  const budget = searchBudget(options);
  const scope = analyzeRule(model, rule);
  if (!scope.supported) return { verdict: 'Unsupported', issues: scope.issues, replayEngines: [] };
  const replayEngines: string[] = [];
  const inconclusive = (reason: Reason, fields?: string[]): Extract<RuleVerdict, { verdict: 'Inconclusive' }> => ({
    verdict: 'Inconclusive', reason, visited: budget.visited, fields, replayEngines,
    sources: [...new Set((fields ?? [...model.nodes.keys()]).flatMap((name) => {
      const node = model.nodes.get(name)!;
      return [node.constraint.cell, node.relevant.cell].filter(({ text }) => text.trim()).map(({ source }) => source);
    }))],
  });
  const incompleteDomain = (incomplete: ReadonlySet<string>): RuleVerdict => {
    const fields = [...incomplete];
    const missingBounds = fields.flatMap<MissingIntegerBound>((field) => {
      const { domain } = model.nodes.get(field)!;
      if (domain.kind !== 'integer') return [];
      const { lower, upper } = domain.bounds;
      if (lower !== undefined && upper !== undefined) return [];
      const missingBound = lower === undefined ? (upper === undefined ? 'both' : 'lower') : 'upper';
      return [{ field, missingBound }];
    });
    return { ...inconclusive('incomplete_domain', fields), missingBounds };
  };
  const extension = { answers: new Map<string, Answer>(), visibility: new Map<string, boolean>() };
  for (const component of scope.components) {
    let found = false;
    const incomplete = walk(model, scope, component, budget, (applicant) => {
      found = true;
      for (const [name, answer] of applicant.answers) extension.answers.set(name, answer);
      for (const [name, visible] of applicant.visibility) extension.visibility.set(name, visible);
      return true;
    });
    if (budget.expired()) return inconclusive('budget_exhausted');
    if (!found) return incomplete.size ? incompleteDomain(incomplete)
      : inconclusive('no_matching_applicant', component);
  }
  const observed: { match?: Answers; candidate?: ReturnType<typeof evidence> } = {};
  const incomplete = walk(model, scope, scope.cone, budget, (applicant) => {
    options.onProfile?.();
    if (!matchesRule(applicant, rule)) return false;
    const violates = applicant.visibility.get(rule.target) !== rule.visible;
    if (!violates && observed.match) return false;
    const full = { answers: new Map([...extension.answers, ...applicant.answers]),
      visibility: new Map([...extension.visibility, ...applicant.visibility]) };
    if (violates) observed.candidate = evidence(model, full);
    else observed.match = evidence(model, full).answers;
    return violates;
  });
  if (budget.expired()) return inconclusive('budget_exhausted');
  const candidate = observed.candidate;
  if (candidate) {
    try {
      const entries = Object.entries(candidate.answers);
      const replayFailure = (replay: Awaited<ReturnType<Replay>>) => {
        if (replay.legal !== true) return 'replay_rejected';
        if (replay.matches !== true || replay.visible !== !rule.visible || !replayEngines.includes(replay.engineVersion) ||
          Object.keys(replay.answers).length !== entries.length ||
          entries.some(([name, answer]) => !Object.hasOwn(replay.answers, name) || replay.answers[name] !== answer)) {
          return 'replay_disagreement';
        }
      };
      replayEngines.push(replayVersion);
      const local = replayCandidate(model, rule, candidate.answers);
      const localFailure = replayFailure(local);
      if (localFailure) {
        return inconclusive(budget.expired() ? 'budget_exhausted' : localFailure);
      }
      let replay = local;
      if (options.replay) {
        const remainingMs = budget.remainingTime();
        if (remainingMs === 0) return inconclusive('budget_exhausted');
        replay = await replayWithDeadline(options.replay, candidate.answers, budget.remainingTime, remainingMs, options.scheduleDeadline);
      }
      const engine = replay?.engineVersion;
      if (typeof engine === 'string' && engine.trim() && !replayEngines.includes(engine)) replayEngines.push(engine);
      if (budget.expired()) return inconclusive('budget_exhausted');
      const failure = options.replay && replayFailure(replay);
      if (failure) return inconclusive(failure);
      return { verdict: 'Counterexample', visited: budget.visited, replayEngines, counterexample: { ...candidate,
        expectedVisible: rule.visible, observedVisible: replay.visible, engineVersion: replay.engineVersion } };
    } catch (error) {
      return inconclusive(error instanceof Error && error.name === 'TimeoutError' ? 'replay_timeout' : 'replay_error');
    }
  }
  if (incomplete.size) return incompleteDomain(incomplete);
  return observed.match ? { verdict: 'Verified', complete: true, visited: budget.visited, match: observed.match, replayEngines }
    : inconclusive('no_matching_applicant');
}

type Finding = { kind: 'unreachable' | 'required_never_shown' | 'contradictory' | 'dead_end';
  field: string; source: string; prefix?: ReturnType<typeof evidence> };

/** Scan interview prefixes, including paths that cannot produce a legal submission. */
export function checkForm(model: FormModel, limits: SearchLimits = {}) {
  const budget = searchBudget(limits);
  const scope = analyzeRule(model);
  const findings: Finding[] = [];
  if (!scope.supported) return { findings, complete: false, issues: scope.issues };
  const shown = new Set<string>();
  const answered = new Set<string>();
  const deadEnds = new Set<string>();
  const incomplete = walk(model, scope, scope.cone, budget, () => false, (node, visible, valid, open, prefix) => {
    if (!visible) return;
    shown.add(node.name);
    if (valid) answered.add(node.name);
    if (node.required && !valid && !open && !deadEnds.has(node.name)) {
      deadEnds.add(node.name);
      const witness = evidence(model, prefix);
      witness.trace.push({ field: node.name, source: node.relevant.cell.source, expression: node.relevant.cell.text, result: true });
      findings.push({ kind: 'dead_end', field: node.name, source: node.constraint.cell.source, prefix: witness });
    }
  });
  const complete = !budget.expired() && !incomplete.size;
  if (complete) for (const node of model.nodes.values()) {
    if (!shown.has(node.name)) {
      findings.push({ kind: 'unreachable', field: node.name, source: node.relevant.cell.source });
      if (node.required) findings.push({ kind: 'required_never_shown', field: node.name, source: node.relevant.cell.source });
    } else if (node.constraint.cell.text.trim() && !answered.has(node.name)) {
      findings.push({ kind: 'contradictory', field: node.name, source: node.constraint.cell.source });
    }
  }
  return { findings, complete, visited: budget.visited, incomplete: [...incomplete], budgetExhausted: budget.stopped };
}

/** Cover outcomes reached by complete legal submissions. A budget stop leaves partial coverage. */
export function generateRespondents(model: FormModel, limits: SearchLimits = {}) {
  const fields = [...model.nodes.values()].filter(({ domain }) => domain.kind !== 'group').map(({ name }) => name);
  const scope = analyzeRule(model);
  const outcomes: { field: string; source: string; kind: 'visible' | 'hidden' | 'constraint_satisfied' }[] = [];
  const respondents: { answers: Answers; covers: number[] }[] = [];
  if (!scope.supported) return { verdict: 'Unsupported' as const, replayEngines: [], fields, outcomes, respondents, issues: scope.issues };
  const budget = searchBudget(limits);
  const ids = new Map<string, number>();
  const profiles = new Map<string, typeof respondents[number]>();
  const incomplete = walk(model, scope, scope.cone, budget, ({ answers, visibility }) => {
    const covers: number[] = [];
    const supplied: [string, number | string][] = [];
    const cover = (field: string, source: string, kind: typeof outcomes[number]['kind']) => {
      const key = `${field}:${kind}`;
      if (!ids.has(key)) { ids.set(key, outcomes.length); outcomes.push({ field, source, kind }); }
      covers.push(ids.get(key)!);
    };
    for (const [name, node] of model.nodes) {
      cover(name, node.relevant.cell.source, visibility.get(name) ? 'visible' : 'hidden');
      const answer = answers.get(name);
      if (typeof answer !== 'number' && typeof answer !== 'string') continue;
      supplied.push([name, answer]);
      if (node.constraint.cell.text.trim()) cover(name, node.constraint.cell.source, 'constraint_satisfied');
    }
    const key = covers.join(',');
    if (!profiles.has(key)) profiles.set(key, { covers, answers: Object.fromEntries(supplied) });
    return false;
  });
  const uncovered = new Set(ids.values());
  const counts = outcomes.map(() => 0);
  while (uncovered.size) {
    let best: typeof respondents[number] | undefined, gain = 0;
    for (const profile of profiles.values()) {
      const added = profile.covers.reduce((sum, id) => sum + Number(uncovered.has(id)), 0);
      if (added > gain) { best = profile; gain = added; }
    }
    respondents.push(best!);
    for (const id of best!.covers) { uncovered.delete(id); counts[id]++; }
  }
  for (let index = respondents.length - 1; index >= 0; index--) {
    if (respondents[index].covers.every((id) => counts[id] > 1)) {
      const [redundant] = respondents.splice(index, 1);
      for (const id of redundant.covers) counts[id]--;
    }
  }
  const reason = budget.expired() ? 'budget_exhausted' : incomplete.size ? 'incomplete_domain' :
    profiles.size ? undefined : 'no_matching_applicant';
  return { verdict: reason ? 'Inconclusive' as const : 'Verified' as const, replayEngines: [], reason, fields, outcomes, respondents,
    visited: budget.visited };
}

export function respondentsCsv({ fields, respondents }: ReturnType<typeof generateRespondents>): string {
  const cell = (value: string | number) => {
    const text = typeof value === 'string' && /^[\s\u0000-\u001f]*[=+\-@]|^[\t\r\n]/u.test(value) ? `'${value}` : String(value);
    return /[,"\r\n]/u.test(text) ? `"${text.replace(/"/gu, '""')}"` : text;
  };
  return [fields.map(cell).join(','), ...respondents.map(({ answers }) => fields.map((field) =>
    cell(Object.hasOwn(answers, field) ? answers[field] : '')).join(','))].join('\r\n') + '\r\n';
}
