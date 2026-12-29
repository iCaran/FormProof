import { Empty, Inactive, evaluateExpression, isChoiceCode, isFieldName, maxInteger, parseExpression,
  ExpressionSyntaxError, type Answer, type Expression } from './expression.ts';
import { comparisons, integerBounds, type IntegerBounds } from './domains.ts';

type Grid = readonly (readonly string[])[];
type Cell = { text: string; source: string };
export type Issue = { feature: string; source: string };
export type ImportedForm = { survey: Grid; choices?: Grid; issues?: readonly Issue[] };
type Predicate = { cell: Cell; tree?: Expression; issues: Issue[] };
type Domain = { kind: 'integer'; bounds: IntegerBounds } | { kind: 'select_one'; codes: ReadonlySet<string> } |
  { kind: 'group' | 'text' | 'opaque' };
export type FormNode = {
  name: string; type: Cell; parent?: FormNode; domain: Domain; required: boolean;
  relevant: Predicate; constraint: Predicate; issues: Issue[];
};
export type FormModel = { nodes: ReadonlyMap<string, FormNode>; issues: readonly Issue[] };
const trim = (value: string) => value.replace(/^[ \t\r\n]+|[ \t\r\n]+$/gu, '');

export function columnName(index: number) {
  let name = '';
  for (let n = index + 1; n; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
  return name;
}

function* rows(grid: Grid, sheet: string, ...mandatory: string[]) {
  const headers = grid[0] ?? [];
  if (new Set(headers.filter(Boolean)).size !== headers.filter(Boolean).length ||
      !mandatory.every((header) => headers.includes(header))) throw new Error(`Invalid ${sheet} headers`);
  for (let index = 1; index < grid.length; index++) {
    const cells = grid[index];
    if (cells.every((value) => trim(value) === '')) continue;
    yield new Map(Array.from({ length: Math.max(headers.length, cells.length) }, (_, i) => {
      const col = columnName(i);
      return [headers[i] || Symbol(), { text: cells[i] ?? '', source: `${sheet}!${col}${index + 1}` }];
    }));
  }
}

function predicate(cell: Cell, context: 'relevance' | 'constraint'): Predicate {
  try { return { cell, tree: parseExpression(cell.text, context), issues: [] }; }
  catch (error) {
    if (!(error instanceof ExpressionSyntaxError)) throw error;
    const token = cell.text.slice(error.start, Math.min(error.end, error.start + 80));
    return { cell, issues: [{ feature: token ? `${error.message} (${token})` : error.message, source: cell.source }] };
  }
}

/** Consume the literal grids delivered by the workbook validator. */
export function buildModel(form: ImportedForm): FormModel {
  const issues = [...(form.issues ?? [])];
  const lists = new Map<string, { codes: Set<string>; issues: Issue[] }>();
  for (const row of rows(form.choices?.length ? form.choices : [['list_name', 'name']], 'choices', 'list_name', 'name')) {
    const list = row.get('list_name')?.text ?? '';
    const cell = row.get('name')!;
    const entry = lists.get(list) ?? { codes: new Set<string>(), issues: [] };
    if (!isChoiceCode(cell.text) || entry.codes.has(cell.text)) {
      entry.issues.push({ feature: 'Invalid or duplicate choice code', source: cell.source });
    }
    entry.codes.add(cell.text);
    lists.set(list, entry);
  }

  const nodes = new Map<string, FormNode>();
  let parent: FormNode | undefined;
  for (const row of rows(form.survey, 'survey', 'type', 'name')) {
    const type = row.get('type')!;
    const name = row.get('name')?.text ?? '';
    const kind = trim(type.text).replace(/^(begin|end)_group$/u, '$1 group');
    const cell = (key: string): Cell => row.get(key) ?? { text: '', source: type.source };
    const excluded: Issue[] = [];
    const exclude = (feature: string, source = type.source) => excluded.push({ feature, source });
    for (const [key, { text, source }] of row) {
      if (!trim(text)) continue;
      if (typeof key === 'string' && (['type', 'name', 'relevant', 'required', 'constraint'].includes(key) ||
          (/^(label|hint)(::.+)?$/u.test(key) && !text.includes('${')))) continue;
      exclude(typeof key === 'string' ? key : 'Unnamed column', source);
    }
    if (kind === 'end group') {
      if (!parent) throw new Error(`Unmatched group at ${type.source}`);
      for (const key of ['relevant', 'required', 'constraint']) {
        if (trim(cell(key).text)) exclude(key, cell(key).source);
      }
      issues.push(...excluded);
      parent = parent.parent;
      continue;
    }
    if (/^(begin|end)[ _]repeat$/u.test(kind)) {
      issues.push({ feature: kind, source: type.source });
      continue;
    }
    if (!isFieldName(name) || nodes.has(name)) throw new Error(`Invalid or duplicate name at ${cell('name').source}`);
    const flag = trim(cell('required').text).toLowerCase();
    const required = flag === 'yes' || flag === 'true';
    if (!required && !['', 'no', 'false'].includes(flag)) exclude('Nonliteral required', cell('required').source);
    const relevant = predicate(cell('relevant'), 'relevance');
    const constraint = predicate(cell('constraint'), 'constraint');
    const select = /^select_one[ \t]+([A-Za-z_][A-Za-z_0-9]*)$/u.exec(kind);
    let domain: Domain = { kind: 'opaque' };
    if (kind === 'begin group') {
      domain = { kind: 'group' };
      for (const key of ['required', 'constraint']) {
        if (trim(cell(key).text)) exclude(`Group ${key}`, cell(key).source);
      }
    } else if (kind === 'integer') {
      domain = { kind, bounds: constraint.tree ? integerBounds(constraint.tree, name) : {} };
    } else if (select) {
      const list = lists.get(select[1]);
      if (!list) exclude('Missing choice list');
      else {
        domain = { kind: 'select_one', codes: list.codes };
        excluded.push(...list.issues);
      }
    } else if (kind === 'text' && !required && relevant.tree?.kind === 'true' && constraint.tree?.kind === 'true') {
      domain = { kind };
    } else if (!excluded.length) exclude(`Unsupported type ${kind}`);
    const node = { name, type, parent, domain, required, relevant, constraint, issues: excluded };
    nodes.set(name, node);
    if (kind === 'begin group') parent = node;
  }
  if (parent) throw new Error(`Unclosed group at ${parent.type.source}`);

  const earlier = new Map<string, FormNode>();
  for (const node of nodes.values()) {
    for (const part of [node.relevant, node.constraint]) {
      if (!part.tree) continue;
      for (const { source, constant } of comparisons(part.tree)) {
        const self = part === node.constraint && (source === null || source === node.name);
        const value = self ? node : earlier.get(source ?? '');
        let feature: string | undefined;
        if (!value) feature = 'Missing, forward or cyclic reference';
        else if (!['integer', 'select_one'].includes(value.domain.kind)) feature = 'Unsupported value source';
        else if (constant === '') continue;
        else if ((value.domain.kind === 'integer') !== (typeof constant === 'number')) feature = 'Operand type mismatch';
        else if (!self && (!value.required || value.relevant.tree?.kind !== 'true' || !encloses(value.parent, node))) {
          feature = 'Source may be empty or inactive';
        }
        if (feature) part.issues.push({ feature: `${feature} (${source ?? '.'})`, source: part.cell.source });
      }
    }
    earlier.set(node.name, node);
  }
  return { nodes, issues };
}

function encloses(group: FormNode | undefined, node: FormNode): boolean {
  for (let parent = node.parent; parent; parent = parent.parent) if (parent === group) return true;
  return group === undefined;
}

export type Applicant = { answers: ReadonlyMap<string, Answer>; visibility: ReadonlyMap<string, boolean> };

export function isVisible(node: FormNode, { answers, visibility }: Applicant,
  alwaysVisibleGroups?: ReadonlySet<string>): boolean {
  if (node.parent && !(visibility.get(node.parent.name) ?? alwaysVisibleGroups?.has(node.parent.name))) return false;
  const { tree, issues, cell } = node.relevant;
  if (!tree || issues.length) throw new Error(`Unsupported at ${cell.source}`);
  return evaluateExpression(tree, answers);
}

export function acceptsAnswer(node: FormNode, value: Answer, answers: ReadonlyMap<string, Answer>): boolean {
  if (value === Inactive) return true;
  if (value === Empty) return !node.required;
  const { domain } = node;
  const valid = domain.kind === 'integer' ? typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= maxInteger
    : domain.kind === 'select_one' && typeof value === 'string' && domain.codes.has(value);
  if (!valid) return false;
  const { tree, issues, cell } = node.constraint;
  if (!tree || issues.length) throw new Error(`Unsupported at ${cell.source}`);
  return evaluateExpression(tree, answers, value);
}

export function evaluateApplicant(model: FormModel, supplied: ReadonlyMap<string, number | string>): Applicant | null {
  if (model.issues.length) throw new Error(`Unsupported at ${model.issues[0].source}`);
  for (const name of supplied.keys()) if (!model.nodes.has(name)) return null;
  const answers = new Map<string, Answer>();
  const visibility = new Map<string, boolean>();
  for (const node of model.nodes.values()) {
    if (node.issues.length) throw new Error(`Unsupported at ${node.issues[0].source}`);
    const visible = isVisible(node, { answers, visibility });
    visibility.set(node.name, visible);
    const { domain, name } = node;
    if ((!visible || domain.kind === 'group') && supplied.has(name)) return null;
    if (domain.kind === 'group') continue;
    const value = visible ? supplied.get(name) ?? Empty : Inactive;
    answers.set(name, value);
    if (!acceptsAnswer(node, value, answers)) return null;
  }
  return { answers, visibility };
}
