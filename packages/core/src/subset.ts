import { evaluateExpression, maxInteger } from './expression.ts';
import { comparisons, partitionIntegers, type Comparison, type IntegerClass } from './domains.ts';
import { type Applicant, type FormModel, type Issue } from './model.ts';

export type RuleCondition = { field: string; operator: Comparison['operator']; value: Comparison['constant'] };
export type ConfirmedRule = RuleCondition & { and?: readonly RuleCondition[]; target: string; visible: boolean };

export function matchesRule(applicant: Applicant, rule: ConfirmedRule): boolean {
  return [rule, ...(rule.and ?? [])].every(({ field, operator, value }) => {
    const answer = applicant.answers.get(field);
    return applicant.visibility.get(field) === true && (typeof answer === 'number' || typeof answer === 'string') &&
      evaluateExpression({ kind: 'compare', source: field, operator, constant: value }, applicant.answers);
  });
}

export function ruleBindingIssues({ nodes }: FormModel, rule: ConfirmedRule): Issue[] {
  const issues: Issue[] = [];
  for (const { field, operator, value } of [rule, ...(rule.and ?? [])]) {
    const node = nodes.get(field);
    const domain = node?.domain;
    const valid = domain?.kind === 'integer'
      ? typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= maxInteger &&
        ['=', '!=', '<', '<=', '>', '>='].includes(operator)
      : domain?.kind === 'select_one' && typeof value === 'string' && domain.codes.has(value) &&
        (operator === '=' || operator === '!=');
    if (!valid) issues.push({ feature: 'Invalid antecedent', source: node?.type.source ?? 'rule.field' });
  }
  const target = nodes.get(rule.target);
  if (!target || target.domain.kind === 'text') {
    issues.push({ feature: 'Invalid target', source: target?.type.source ?? 'rule.target' });
  }
  return issues;
}

/** Close over known relevance and legality dependencies. Disconnected nodes still need legal completions. */
export function analyzeRule(model: FormModel, rule?: ConfirmedRule) {
  const { nodes } = model;
  const issues = [...model.issues, ...(rule ? ruleBindingIssues(model, rule) : [])];
  const conditions = rule ? [rule, ...(rule.and ?? [])] : [];
  const neighbors = new Map([...nodes.keys()].map((name) => [name, new Set<string>()]));
  const constants = new Map([...nodes.keys()].map((name) => [name, new Set<number>()]));
  const link = (from: string, to: string) => {
    if (!neighbors.has(to)) return;
    neighbors.get(from)!.add(to);
    neighbors.get(to)!.add(from);
  };
  for (const { field, value } of conditions) if (typeof value === 'number') constants.get(field)?.add(value);
  const alwaysVisibleGroups = new Set<string>();
  for (const node of nodes.values()) {
    // Only a parent that can hide descendants couples their visibility and legality.
    if (node.parent && !alwaysVisibleGroups.has(node.parent.name)) link(node.name, node.parent.name);
    else if (node.domain.kind === 'group' && node.relevant.tree?.kind === 'true') alwaysVisibleGroups.add(node.name);
    for (const part of [node.relevant, node.constraint]) {
      if (!part.tree) continue;
      for (const { source, constant } of comparisons(part.tree)) {
        const name = source ?? node.name;
        link(node.name, name);
        if (typeof constant === 'number') constants.get(name)?.add(constant);
      }
    }
  }

  function closure(roots: Iterable<string>) {
    const connected = new Set([...roots].filter((name) => nodes.has(name)));
    for (const name of connected) for (const neighbor of neighbors.get(name)!) connected.add(neighbor);
    return connected;
  }
  const connected = closure(rule ? [rule.target, ...conditions.map(({ field }) => field)] : nodes.keys());
  const cone: string[] = [];
  const completion: string[] = [];
  const fixedBlank = new Set<string>();
  for (const node of nodes.values()) {
    const retained = connected.has(node.name);
    (retained ? cone : completion).push(node.name);
    issues.push(...node.issues, ...node.relevant.issues);
    if (node.domain.kind === 'text' || (!retained && !node.required && node.constraint.issues.length)) {
      fixedBlank.add(node.name);
    } else issues.push(...node.constraint.issues);
  }
  if (issues.length) return { supported: false, verdict: 'Unsupported', cone, completion, issues } as const;

  const integerClasses = new Map<string, IntegerClass[] | undefined>();
  for (const node of nodes.values()) {
    if (node.domain.kind === 'integer' && !fixedBlank.has(node.name)) {
      integerClasses.set(node.name, partitionIntegers(node.domain.bounds, constants.get(node.name)!));
    }
  }
  const componentByName = new Map<string, string[]>();
  for (const name of completion) {
    if (componentByName.has(name)) continue;
    const component: string[] = [];
    for (const member of closure([name])) componentByName.set(member, component);
  }
  for (const name of completion) componentByName.get(name)!.push(name);
  const components = [...new Set(componentByName.values())];
  return { supported: true, cone, completion, components, alwaysVisibleGroups, fixedBlank, integerClasses, constants } as const;
}
