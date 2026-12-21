import { comparisons } from '../../../packages/core/src/domains.ts';
import { buildModel, type FormNode, type ImportedForm } from '../../../packages/core/src/model.ts';
import { replayCandidate } from '../../../packages/core/src/replay.ts';
import { parseRule } from '../../../packages/core/src/rule.ts';
import { analyzeRule } from '../../../packages/core/src/subset.ts';
import { verifyRule, type RuleVerdict } from '../../../packages/core/src/verify.ts';
import { applyRepair, searchRepairs, type RepairEdit } from '../../../packages/kernel/src/repair.ts';
import { replayTiming } from '../../replay-timing.ts';
import { assertImportedForm, importWorkbook } from './xlsx.ts';

const examples = {
  Scholarship: ['age', 'Applicant age', 'followup', 'Scholarship follow-up', '18'],
  'Youth transit': ['age', 'Rider age', 'discount', 'Youth fare details', '16'],
  'Library membership': ['age', 'Member age', 'consent', 'Guardian consent', '13'],
  'AI-written clinic intake': ['age', 'Patient age', 'contact', 'Contact preferences', '18'],
  'AI-written event signup': ['age', 'Guest age', 'waiver', 'Adult waiver', '21'],
} as const;
type Demo = keyof typeof examples;

export type Book = { name: string; form: ImportedForm; demo?: Demo; sha256?: string };
export type Request = { file?: File; demo?: Demo; book?: Book; rule?: string; repair?: RepairEdit[]; suggest?: boolean; previous?: Book;
  applicant?: Record<string, string | number> };

function sameReference(before?: FormNode, after?: FormNode): boolean {
  const type = (node: FormNode) => node.type.text.trim().replace(/[ \t]+/gu, ' ').replace(/^begin_group$/u, 'begin group');
  if (!before || !after || type(before) !== type(after)) return false;
  let oldGroup = before.parent, newGroup = after.parent;
  while (oldGroup && newGroup) {
    if (oldGroup.name !== newGroup.name) return false;
    oldGroup = oldGroup.parent;
    newGroup = newGroup.parent;
  }
  return !oldGroup && !newGroup;
}

export async function analyze({ file, demo, book, rule, repair, suggest, previous, applicant }: Request) {
  if (demo && !Object.hasOwn(examples, demo)) throw new Error('Invalid demo.');
  if (rule !== undefined && (typeof rule !== 'string' || rule.length > 8192)) throw new Error('Invalid rule.');
  for (const input of [book, previous]) if (input) {
    if (typeof input.name !== 'string' || input.name.length > 1024) throw new Error('Invalid workbook name.');
    if (input.sha256 !== undefined && (typeof input.sha256 !== 'string' || !/^[a-f0-9]{64}$/u.test(input.sha256))) {
      throw new Error('Invalid workbook SHA-256.');
    }
    assertImportedForm(input.form);
  }
  if (repair && (!Array.isArray(repair) || repair.length > 2 || repair.some((edit) => !edit ||
    !Number.isInteger(edit.row) || edit.row < 0 || edit.row >= 1000 ||
    !Number.isInteger(edit.column) || edit.column < 0 || edit.column >= 64 ||
    [edit.before, edit.after].some((text) => typeof text !== 'string' || text.length > 8192)))) {
    throw new Error('Invalid repair.');
  }
  if (file) {
    const form = await importWorkbook(file);
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    book = { name: file.name, form, sha256 };
  }
  if (demo) {
    const [field, label, target, targetLabel, cutoff] = examples[demo];
    const visible = demo !== 'Library membership';
    const operator = visible ? '>' : '<=';
    book = { name: `${demo}.xlsx`, demo, form: { survey: [
      ['type', 'name', 'label', 'relevant', 'required', 'constraint'],
      ['integer', field, label, '', 'yes', demo === 'Scholarship' ? '. >= 17 and . <= 19' : '. >= 0 and . <= 120'],
      ['integer', target, targetLabel, '${' + field + `} ${operator} ${cutoff}`, '', '. >= 0 and . <= 1'],
    ] } };
    rule ??= `When ${field} >= ${cutoff} then ${target} must be ${visible ? 'visible' : 'hidden'}`;
  }
  if (!book) throw new Error('Open a workbook first.');
  if (repair && book.demo) {
    previous = book;
    book = { name: `${book.demo} (revised).xlsx`, demo: book.demo, form: applyRepair(book.form, repair) };
  }
  assertImportedForm(book.form);
  const model = buildModel(book.form);
  const [header, ...rows] = book.form.survey;
  const labelColumn = header.indexOf('label');
  const fields = [...model.nodes.values()].map((node) => {
    const row = Number(/\d+$/u.exec(node.type.source)?.[0]);
    const parents = [];
    for (let parent = node.parent; parent; parent = parent.parent) parents.push(parent.name);
    const parts = [node.relevant, node.constraint];
    return { name: node.name, label: rows[row - 2]?.[labelColumn] || node.name, kind: node.domain.kind, parents,
      required: node.required, source: node.type.source, cells: parts.map(({ cell }) => cell),
      dependencies: [...new Set([...(node.parent ? [node.parent.name] : []), ...parts.flatMap(({ tree }) =>
        tree ? [...comparisons(tree)].flatMap(({ source }) => source && source !== node.name ? [source] : []) : [])])],
    };
  });
  const proposed = rule ? parseRule(rule) : undefined;
  const old = previous && buildModel(previous.form).nodes;
  const needsConfirmation = proposed && old && [proposed.target, proposed.field, ...(proposed.and ?? []).map(({ field }) => field)]
    .some((name) => !sameReference(old.get(name), model.nodes.get(name)));
  const parsed = needsConfirmation ? undefined : proposed;
  const scope = analyzeRule(model, parsed);
  const issues = [...new Map([...model.issues, ...[...model.nodes.values()].flatMap((node) =>
    [...node.issues, ...node.relevant.issues, ...node.constraint.issues])].map((issue) => [JSON.stringify(issue), issue])).values()];
  const budget = 100_000;
  let profiles = 0;
  const result: RuleVerdict | undefined = parsed ? await verifyRule(model, parsed, {
    maxNodes: budget, ...replayTiming, onProfile: () => { profiles++; },
  }) : undefined;
  const repairs = suggest && parsed ? await searchRepairs(book.form, [parsed], { maxNodes: budget }) : undefined;
  const changes = old ? [...new Set([...old.keys(), ...model.nodes.keys()])].flatMap((name) =>
    (['relevant', 'constraint'] as const).flatMap((part) => {
      const before = old.get(name)?.[part].cell, after = model.nodes.get(name)?.[part].cell;
      return (before?.text || after?.text) && (before?.text !== after?.text || before?.source !== after?.source) ? [{ before, after }] : [];
    })) : [];
  const replay = parsed && applicant && replayCandidate(model, parsed, applicant);
  const prior = replay && (replay.unresolved ? 'Could not determine if the previous applicant is legal.' :
    !replay.legal ? 'The previous applicant is no longer legal.' : !replay.matches ?
      'The previous applicant is outside this policy.' : replay.visible === parsed?.visible ?
      'The previous applicant now meets the policy.' : 'The previous applicant still violates the policy.');
  return { book, rule: needsConfirmation ? undefined : rule, unconfirmedRule: needsConfirmation ? rule : undefined,
    target: parsed?.target, fields, scope: scope.cone, issues,
    result: result && { ...result, workbookSha256: book.sha256 }, profiles, budget, changes, prior,
    priorReplayEngine: replay ? replay.engineVersion : undefined, priorWorkbookSha256: replay ? book.sha256 : undefined, repairs };
}

export type Snapshot = Awaited<ReturnType<typeof analyze>>;
const worker = globalThis as unknown as { onmessage: (event: MessageEvent<Request>) => void; postMessage: (message: unknown) => void };
worker.onmessage = async ({ data }) => {
  try {
    const snapshot = await analyze(data);
    if (JSON.stringify(snapshot).length > 8 * 1024 * 1024) throw new Error('Analysis response exceeds 8 MB.');
    worker.postMessage({ snapshot });
  }
  catch (error) { worker.postMessage({ error: error instanceof Error ? error.message : 'Analysis failed.' }); }
};
