import { ExpressionSyntaxError, maxInteger, parseExpression, type Expression } from '../../core/src/expression.ts';
import { buildModel, columnName, type FormModel, type ImportedForm } from '../../core/src/model.ts';
import type { ConfirmedRule } from '../../core/src/subset.ts';
import { verifyRule } from '../../core/src/verify.ts';
import type { Predicate } from './oracle.ts';
import { mutations } from './shrink.ts';

export type RepairEdit = { row: number; column: number; source: string; before: string; after: string };

function predicate(tree: Expression): Predicate {
  if (tree.kind === 'compare') return { kind: 'compare', field: tree.source ?? '.', operator: tree.operator, value: tree.constant };
  if (tree.kind === 'not') return { kind: 'not', operand: predicate(tree.operand) };
  if (tree.kind === 'true') throw new Error('A blank expression has no predicate to mutate');
  return { kind: tree.kind, left: predicate(tree.left), right: predicate(tree.right) };
}

function print(tree: Predicate): string {
  if (tree.kind === 'compare') {
    const field = tree.field === '.' ? '.' : '${' + tree.field + '}';
    return `${field} ${tree.operator} ${typeof tree.value === 'string' ? `'${tree.value}'` : tree.value}`;
  }
  return tree.kind === 'not' ? `not(${print(tree.operand)})` : `(${print(tree.left)}) ${tree.kind} (${print(tree.right)})`;
}

function* edits(form: ImportedForm, model: FormModel, rules: readonly ConfirmedRule[], changeLegality: boolean) {
  const header = form.survey[0];
  const needsAnswer = new Set([...model.nodes.values()].flatMap(({ relevant, constraint }) =>
    [...relevant.issues, ...constraint.issues].flatMap(({ feature }) => /^Source may be empty or inactive \((\w+)\)$/u.exec(feature)?.[1] ?? [])));
  const targets = new Set<string>();
  for (const rule of rules) for (let node = model.nodes.get(rule.target); node; node = node.parent) targets.add(node.name);
  for (const node of model.nodes.values()) {
    const row = Number(/\d+$/u.exec(node.type.source)?.[0]) - 1;
    for (const key of ['relevant', 'required', 'constraint'] as const) {
      const column = header.indexOf(key);
      if (column < 0) continue;
      const before = form.survey[row][column] ?? '';
      const source = `survey!${columnName(column)}${row + 1}`;
      const edit = (after: string): RepairEdit => ({ row, column, source, before, after });
      if (key === 'required') {
        if (!node.required && needsAnswer.has(node.name)) yield edit('yes');
        continue;
      }
      if (key === 'relevant' && !targets.has(node.name)) continue;
      const { tree } = node[key];
      if (key === 'constraint' && node.domain.kind === 'integer' && tree) {
        const { lower, upper } = node.domain.bounds;
        for (const [bound, clause] of [[lower, `. >= ${-maxInteger}`], [upper, `. <= ${maxInteger}`]] as const) {
          if (bound === undefined) yield edit(tree.kind === 'true' ? clause : `(${before}) and ${clause}`);
        }
      }
      if (key === 'constraint' && !changeLegality) continue;
      if (!tree) {
        try { parseExpression(before, key === 'relevant' ? 'relevance' : key); }
        catch (error) {
          if (error instanceof ExpressionSyntaxError && error.message.startsWith('Unexpected trailing token') &&
              !before.slice(error.end).trim()) yield edit(before.slice(0, error.start).trimEnd());
        }
      } else if (tree.kind === 'true') {
        if (key === 'relevant') for (const rule of rules.filter(({ target }) => target === node.name)) {
          const condition = [rule, ...(rule.and ?? [])].map(({ field, operator, value }) =>
            print({ kind: 'compare', field, operator, value })).join(' and ');
          yield edit(rule.visible ? condition : `not(${condition})`);
        }
      } else for (const variant of mutations(predicate(tree), function* (term) {
        const input = model.nodes.get(term.field === '.' ? node.name : term.field);
        if (input?.domain.kind === 'select_one' && !input.domain.codes.has(String(term.value))) {
          for (const value of input.domain.codes) yield { ...term, value };
        }
        if (!input) for (const field of new Set(rules.flatMap((rule) => [rule, ...(rule.and ?? [])].map((part) => part.field)))) {
          yield { ...term, field };
        }
      })) yield edit(print(variant));
    }
  }
}

export function applyRepair(form: ImportedForm, changes: readonly RepairEdit[]): ImportedForm {
  const survey = [...form.survey];
  for (const { row, column, before, after } of changes) {
    const cells = [...survey[row]];
    if ((cells[column] ?? '') !== before) throw new Error('Repair does not match the original cell');
    while (cells.length <= column) cells.push('');
    cells[column] = after;
    survey[row] = cells;
  }
  return { ...form, survey };
}

export async function searchRepairs(form: ImportedForm, rules: readonly ConfirmedRule[], { maxNodes = 100_000 } = {}) {
  const model = buildModel(form);
  const verify = (revision: FormModel) => Promise.all(rules.map((rule) => verifyRule(revision, rule, { maxNodes })));
  const baseline = await verify(model);
  const failed = rules.filter((_, i) => baseline[i].verdict !== 'Verified');
  const changeLegality = baseline.some((result) => result.verdict === 'Inconclusive' && result.reason === 'no_matching_applicant') &&
    !baseline.some(({ verdict }) => verdict === 'Counterexample');
  const candidates: { distance: number; edits: RepairEdit[]; receipt: { schemaVersion: number; maxNodes: number;
    checks: { rule: ConfirmedRule; before: typeof baseline[number]; after: typeof baseline[number] }[] } }[] = [];
  const bounds = [...model.nodes.values()].flatMap(({ name, domain }) => domain.kind === 'integer' ? [{ name, ...domain.bounds }] : []);
  const seen = new Set(['[]']);
  let frontier: RepairEdit[][] = [[]], examined = 0, budgetExhausted = false;
  search: for (let distance = 1; distance <= 2 && failed.length; distance++) {
    const next: typeof frontier = [];
    for (const previous of frontier) {
      const current = previous.length ? applyRepair(form, previous) : form;
      for (const edit of edits(current, previous.length ? buildModel(current) : model, failed, changeLegality)) {
        const same = (item: RepairEdit) => item.row === edit.row && item.column === edit.column;
        const before = previous.find(same)?.before ?? edit.before;
        if (edit.before === edit.after) continue;
        const changes = previous.filter((item) => !same(item));
        if (before !== edit.after) changes.push({ ...edit, before });
        changes.sort((a, b) => a.row - b.row || a.column - b.column);
        const key = JSON.stringify(changes.map(({ row, column, after }) => [row, column, after]));
        if (seen.has(key)) continue;
        if (examined === 512) { budgetExhausted = true; break search; }
        seen.add(key);
        examined++;
        const updated = buildModel(applyRepair(form, changes));
        const checks = (await verify(updated)).map((after, i) => ({ rule: rules[i], before: baseline[i], after }));
        const preservesBounds = bounds.every(({ name, lower, upper }) => {
          const domain = updated.nodes.get(name)?.domain;
          return domain?.kind === 'integer' && (lower === undefined || domain.bounds.lower !== undefined) &&
            (upper === undefined || domain.bounds.upper !== undefined);
        });
        if (preservesBounds && checks.every(({ before, after }) => after.verdict === 'Verified' ||
          (after.verdict === 'Counterexample' && before.verdict !== 'Verified')) &&
          checks.some(({ before, after }) => before.verdict !== 'Verified' && after.verdict === 'Verified')) {
          candidates.push({ distance, edits: changes, receipt: { schemaVersion: 1, maxNodes, checks } });
          if (candidates.length === 3) break search;
        }
        if (distance === 1) next.push(changes);
      }
    }
    frontier = next;
  }
  return { baseline, examined, budgetExhausted, candidates };
}
