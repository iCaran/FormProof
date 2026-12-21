#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { openAsBlob } from 'node:fs';
import { stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { replayTiming } from '../../replay-timing.ts';
import { importWorkbook } from '../../web/src/xlsx.ts';
import { buildModel, checkForm, generateRespondents, parseRule, respondentsCsv, verifyRule } from '../../../packages/core/src/index.mjs';
import { ruleBindingIssues } from '../../../packages/core/src/subset.ts';
import { compare } from '../../../packages/kernel/src/compare.ts';
import { generate } from '../../../packages/kernel/src/generate.ts';
import { searchRepairs } from '../../../packages/kernel/src/repair.ts';
import { renderReport } from './report.mjs';

const help = 'Usage: formproof --help\n';
const commands = {
  check: 'formproof check <workbook.xlsx> [--max-nodes N] [--format json|html]',
  prove: 'formproof prove <workbook.xlsx> --rule "When CONDITION then FIELD must be visible" [--max-nodes N] [--format json|html]',
  bench: 'formproof bench [--seed N] [--count N] [--format json|html]',
  generate: 'formproof generate <workbook.xlsx> [--max-nodes N] [--format json|csv]',
  repair: 'formproof repair <workbook.xlsx> --rule POLICY [--rule POLICY ...] [--max-nodes N] [--format json|html]',
};
const usage = Object.values(commands).join('\n') + '\n';
const stringOption = /** @type {const} */ ({ type: 'string' });
const exitCodes = { Verified: 0, Counterexample: 1, Inconclusive: 2, Unsupported: 2 };

/** @param {string} value @param {string} option @param {number} minimum @param {number} maximum */
function integer(value, option, minimum, maximum) {
  const number = Number(value);
  if (!/^\d+$/u.test(value) || !Number.isSafeInteger(number) || number < minimum || number > maximum) {
    throw new Error(`${option} must be an integer from ${minimum} through ${maximum}`);
  }
  return number;
}

/** @param {string} path */
async function load(path) {
  if (!(await stat(path)).isFile()) throw new Error('Expected a regular XLSX file');
  const blob = await openAsBlob(path);
  if (blob.size > 1024 * 1024) throw new Error('Workbook exceeds 1 MB');
  const bytes = await blob.arrayBuffer();
  const sha256 = createHash('sha256').update(new Uint8Array(bytes)).digest('hex');
  return { file: new File([bytes], basename(path)), sha256 };
}

/** @param {number} seed @param {number} count */
async function bench(seed, count) {
  if (seed + count > 0x100000000) throw new Error('Benchmark range exceeds the last uint32 seed');
  const started = performance.now();
  const engines = new Set();
  for (let offset = 0; offset < count; offset++) {
    const finding = await compare(generate(seed + offset));
    if (typeof finding.actual !== 'string') {
      for (const engine of finding.actual.replayEngines) engines.add(engine);
    }
    if (finding.mismatch) return /** @type {const} */ ({ verdict: 'Inconclusive', reason: 'oracle_disagreement',
      seed, count, checked: offset + 1, failingSeed: seed + offset, finding, replayEngines: [...engines] });
  }
  return /** @type {const} */ ({ verdict: 'Verified', seed, count, checked: count,
    replayEngines: [...engines], durationMs: Math.round(performance.now() - started) });
}

/** @param {'check' | 'prove' | 'generate' | 'repair'} command @param {string} path @param {number} maxNodes @param {string[]} rules */
async function inspect(command, path, maxNodes, rules) {
  const { file, sha256 } = await load(path);
  const workbook = { name: basename(path), sha256 };
  const context = { workbook, maxNodes, ruleText: command === 'prove' ? rules[0] : undefined };
  const form = await importWorkbook(file);
  const model = buildModel(form);
  const policies = rules.map((text) => {
    const rule = parseRule(text);
    const [issue] = ruleBindingIssues(model, rule);
    if (issue) throw new Error(`${issue.feature} at ${issue.source}`);
    return rule;
  });
  if (command === 'repair') {
    const result = await searchRepairs(form, policies, { maxNodes });
    /** @type {keyof typeof exitCodes} */
    const verdict = result.baseline.some(({ verdict }) => verdict === 'Unsupported') ? 'Unsupported' :
      result.baseline.some(({ verdict }) => verdict === 'Inconclusive') ? 'Inconclusive' :
        result.baseline.some(({ verdict }) => verdict === 'Counterexample') ? 'Counterexample' : 'Verified';
    const checks = result.candidates.flatMap(({ receipt }) => receipt.checks.map(({ after }) => after));
    const replayEngines = [...new Set([...result.baseline, ...checks].flatMap(({ replayEngines }) => replayEngines))];
    return { ...context, verdict, rules, ...result, replayEngines };
  }
  if (command === 'generate') return { ...context, ...generateRespondents(model, { maxNodes }) };
  if (command === 'prove') {
    const [rule] = policies;
    return { ...context, rule, ...await verifyRule(model, rule, { maxNodes, ...replayTiming }) };
  }
  const scan = checkForm(model, { maxNodes });
  if (scan.issues) return /** @type {const} */ ({ ...context, verdict: 'Unsupported', issues: scan.issues });
  const reason = scan.budgetExhausted ? 'budget_exhausted' : !scan.complete ? 'incomplete_domain' :
    scan.findings.length ? 'structural_findings' : undefined;
  return /** @type {const} */ ({ ...context, verdict: reason ? 'Inconclusive' : 'Verified', reason, ...scan });
}

const [command, ...args] = process.argv.slice(2);
if (command === '--help' && !args.length) {
  process.stdout.write(help);
} else if (!command || command === 'help') {
  process.stdout.write(usage);
} else if (command !== 'check' && command !== 'prove' && command !== 'bench' && command !== 'generate' && command !== 'repair') {
  process.stderr.write(help);
  process.exitCode = 2;
} else if (args.length === 1 && args[0] === '--help') {
  process.stdout.write(`${commands[command]}\n`);
} else {
  try {
    const { values: { format, rule: rules = [], seed, count, 'max-nodes': limit }, positionals } = parseArgs({
      args, allowPositionals: true, options: { format: { ...stringOption, default: 'json' },
        seed: stringOption, count: stringOption, 'max-nodes': stringOption, rule: { ...stringOption, multiple: true } },
    });
    if (format !== 'json' && format !== (command === 'generate' ? 'csv' : 'html')) throw new Error(`Usage: ${commands[command]}`);
    if (positionals.length !== (command === 'bench' ? 0 : 1)) throw new Error(`Usage: ${commands[command]}`);
    if ((command !== 'prove' && command !== 'repair' && rules.length) || (command === 'bench' ? limit !== undefined :
      seed !== undefined || count !== undefined)) throw new Error(`Usage: ${commands[command]}`);
    if (((command === 'prove' || command === 'repair') && !rules.length) || rules.some((rule) => !rule.trim()) ||
      (command === 'prove' && rules.length !== 1)) throw new Error(`Usage: ${commands[command]}`);
    const result = command === 'bench'
      ? await bench(integer(seed ?? '716807', '--seed', 0, 0xffffffff), integer(count ?? '100', '--count', 1, 10_000))
      : await inspect(command, positionals[0], integer(limit ?? '100000', '--max-nodes', 0, Number.MAX_SAFE_INTEGER), rules);
    const report = { schemaVersion: 1, command, ...result };
    if (format === 'csv') {
      if ('respondents' in result) process.stdout.write(respondentsCsv(result));
      if (result.verdict !== 'Verified') process.stderr.write(renderReport(report, 'json'));
    } else if (format === 'json' || format === 'html') process.stdout.write(renderReport(report, format));
    process.exitCode = exitCodes[result.verdict];
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Command failed';
    process.stderr.write(`FormProof: ${JSON.stringify(message)}\n`);
    process.exitCode = 2;
  }
}
