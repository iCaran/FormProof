import { Empty, Inactive, maxInteger, type Answer, type Expression } from './expression.ts';
import type { Applicant, FormModel, FormNode } from './model.ts';
import type { ConfirmedRule, RuleCondition } from './subset.ts';

type Value = string | number;
type Comparison = Extract<Expression, { kind: 'compare' }>;
type Instruction = 'true' | 'not' | 'and' | 'or' | Comparison;
type Program = { instructions: Instruction[]; reads: Set<string> };

const integer = (value: Value): value is number =>
  typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= maxInteger;

function compare(value: Answer | undefined, operator: Comparison['operator'], constant: Value): boolean | null {
  const numeric = typeof value === 'number' && integer(value) && integer(constant);
  const choice = typeof value === 'string' && typeof constant === 'string';
  if (!numeric && !choice) return null;
  if (operator === '=') return value === constant;
  if (operator === '!=') return value !== constant;
  if (!numeric) return null;
  switch (operator) {
    case '<': return value < constant;
    case '<=': return value <= constant;
    case '>': return value > constant;
    case '>=': return value >= constant;
  }
}

function compile(tree: Expression | undefined): Program {
  const instructions: Instruction[] = [];
  const reads = new Set<string>();
  const pending = tree ? [tree] : [];
  // Visit operators before their inputs, then reverse into stack-machine order.
  for (let next = pending.pop(); next; next = pending.pop()) {
    instructions.push(next.kind === 'compare' ? next : next.kind);
    switch (next.kind) {
      case 'and': case 'or': pending.push(next.left, next.right); break;
      case 'not': pending.push(next.operand); break;
      case 'compare': if (next.source !== null) reads.add(next.source); break;
    }
  }
  return { instructions: tree ? instructions.reverse() : ['true'], reads };
}

function run(program: Program, answers: ReadonlyMap<string, Answer>, current?: Value): boolean | null {
  const stack: boolean[] = [];
  for (const instruction of program.instructions) {
    if (typeof instruction === 'object') {
      const { source, operator, constant } = instruction;
      const result = compare(source === null ? current : answers.get(source), operator, constant);
      if (result === null) return null;
      stack.push(result);
    } else if (instruction === 'true') {
      stack.push(true);
    } else if (instruction === 'not') {
      stack.push(!stack.pop());
    } else {
      const right = stack.pop()!;
      const left = stack.pop()!;
      stack.push(instruction === 'and' ? left && right : left || right);
    }
  }
  return stack.pop()!;
}

function acceptsValue(node: FormNode, value: Value): boolean {
  switch (node.domain.kind) {
    case 'integer': return integer(value);
    case 'select_one': return typeof value === 'string' && node.domain.codes.has(value);
    default: return false;
  }
}

/** Settle visibility in dependency order, then validate the completed answer set. */
export function evaluateReplayApplicant(model: FormModel, supplied: ReadonlyMap<string, Value>): Applicant | null {
  if (model.issues.length || [...supplied.keys()].some((name) => !model.nodes.has(name))) return null;
  const schedule = new Map<string, { relevant: Program; constraint: Program; waiting: Set<string> }>();
  const dependents = new Map<string, string[]>();
  const ready: string[] = [];
  for (const [name, node] of model.nodes) {
    if ([node.issues, node.relevant.issues, node.constraint.issues].some((issues) => issues.length)) return null;
    const relevant = compile(node.relevant.tree);
    const constraint = compile(node.constraint.tree);
    const waiting = new Set(relevant.reads);
    if (node.parent) waiting.add(node.parent.name);
    if ([...waiting, ...constraint.reads].some((source) => !model.nodes.has(source))) return null;
    schedule.set(name, { relevant, constraint, waiting });
    if (!waiting.size) ready.push(name);
    for (const source of waiting) {
      const followers = dependents.get(source) ?? [];
      followers.push(name);
      dependents.set(source, followers);
    }
  }

  const answers = new Map<string, Answer>();
  const visibility = new Map<string, boolean>();
  for (const name of ready) {
    const node = model.nodes.get(name)!;
    const parentVisible = !node.parent || visibility.get(node.parent.name) === true;
    const visible = parentVisible && run(schedule.get(name)!.relevant, answers);
    if (visible === null) return null;
    visibility.set(name, visible);
    if (node.domain.kind !== 'group') answers.set(name, visible ? supplied.get(name) ?? Empty : Inactive);
    for (const follower of dependents.get(name) ?? []) {
      const waiting = schedule.get(follower)!.waiting;
      waiting.delete(name);
      if (!waiting.size) ready.push(follower);
    }
  }
  if (visibility.size !== model.nodes.size) return null;

  for (const [name, node] of model.nodes) {
    const value = supplied.get(name);
    if (node.domain.kind === 'group' || !visibility.get(name)) {
      if (supplied.has(name)) return null;
    } else if (value === undefined) {
      if (node.required) return null;
    } else if (!acceptsValue(node, value) || run(schedule.get(name)!.constraint, answers, value) !== true) {
      return null;
    }
  }
  return { answers, visibility };
}

export const replayVersion = 'formproof-replay/1';

export function replayCandidate(model: FormModel, rule: ConfirmedRule, supplied: Readonly<Record<string, Value>>) {
  const applicant = evaluateReplayApplicant(model, new Map(Object.entries(supplied)));
  if (!applicant) return { legal: false, matches: false, visible: false, answers: {}, engineVersion: replayVersion };

  const matches = ({ field, operator, value }: RuleCondition) => applicant.visibility.get(field) === true &&
    compare(applicant.answers.get(field), operator, value) === true;
  const visible = applicant.visibility.get(rule.target);
  const answers = Object.fromEntries([...applicant.answers].filter((entry): entry is [string, Value] =>
    typeof entry[1] === 'number' || typeof entry[1] === 'string'));
  return { legal: true, matches: matches(rule) && (rule.and ?? []).every(matches) && visible !== undefined,
    visible: visible === true, answers, engineVersion: replayVersion };
}
