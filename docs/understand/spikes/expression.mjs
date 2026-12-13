import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const packages = createRequire(new URL('../../../node_modules/u5-expression/package.json', import.meta.url));
const { JSDOM } = packages('jsdom');
const { window } = new JSDOM('<form/>', { contentType: 'text/xml' });
for (const name of ['document', 'Document', 'Element', 'Node', 'XPathResult']) globalThis[name] = window[name];
const xpathEntry = packages.resolve('@getodk/xpath');
// The published ESM bundle's embedded parser expects these CommonJS globals during startup.
globalThis.__dirname = dirname(xpathEntry);
globalThis.module = { exports: {} };
const { DEFAULT_DOM_ADAPTER, XFormsXPathEvaluator } = await import(pathToFileURL(xpathEntry)).finally(() => {
  delete globalThis.__dirname;
  delete globalThis.module;
});

const seed = 0x4f444b;
let state = seed;
function pick(choices) {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return choices[Math.floor((state / 0x100000000) * choices.length)];
}

const fields = ['a', 'b', 'c'];
const textValues = ['', '', ' ', '0', '2', '-2', '02', '.5', '2.', 'yes', '1e2', '+2', '0x10', '\u00a02'];
const instanceValues = [null, null, ...textValues];
const literalValues = [false, true, -2, 0, 0.5, 2, 16, 100, ...textValues];
const comparisons = ['=', '!=', '<', '<=', '>', '>='];
const booleanOps = ['and', 'or', 'not'];
const path = field => ({ op: 'path', field });
const literal = value => ({ op: 'literal', value });
const operand = () => pick([true, true, false]) ? path(pick(fields)) : literal(pick(literalValues));

function expression(depth) {
  const op = pick(depth ? [...comparisons, ...booleanOps, ...booleanOps, 'operand'] : [...comparisons, 'operand']);
  if (op === 'operand') return operand();
  if (op === 'not') return { op, left: expression(depth - 1) };
  if (booleanOps.includes(op)) return { op, left: expression(depth - 1), right: expression(depth - 1) };
  return { op, left: operand(), right: operand() };
}

function xpath(node, coverage) {
  coverage[node.op] = (coverage[node.op] ?? 0) + 1;
  if (node.op === 'path') return `/form/${node.field}`;
  if (node.op === 'literal') {
    if (typeof node.value === 'boolean') return `${node.value}()`;
    return typeof node.value === 'string' ? `'${node.value}'` : String(node.value);
  }
  if (node.op === 'not') return `not(${xpath(node.left, coverage)})`;
  return `(${xpath(node.left, coverage)} ${node.op} ${xpath(node.right, coverage)})`;
}

const boolean = value => Array.isArray(value) ? value.length > 0 : Boolean(value);
function number(value) {
  if (typeof value !== 'string') return Number(value);
  return /^[\t\n\r ]*-?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)[\t\n\r ]*$/u.test(value) ? Number(value) : NaN;
}

function compare(op, left, right) {
  const equality = op === '=' || op === '!=';
  const leftSet = Array.isArray(left);
  const rightSet = Array.isArray(right);
  const relation = (a, b) => {
    switch (op) {
      case '=': return a === b;
      case '!=': return a !== b;
      case '<': return a < b;
      case '<=': return a <= b;
      case '>': return a > b;
      case '>=': return a >= b;
      default: throw new Error(`Unknown comparison ${op}`);
    }
  };
  if (equality && (typeof left === 'boolean' || typeof right === 'boolean')) {
    return relation(boolean(left), boolean(right));
  }
  const coerce = !equality || typeof left === 'number' || typeof right === 'number' ? number : String;
  return (leftSet ? left : [left]).some(a => (rightSet ? right : [right]).some(b => relation(coerce(a), coerce(b))));
}

function evaluate(node, values) {
  if (node.op === 'path') return values[node.field] === null ? [] : [values[node.field]];
  if (node.op === 'literal') return node.value;
  const left = evaluate(node.left, values);
  if (node.op === 'not') return !boolean(left);
  if (node.op === 'and') return boolean(left) && boolean(evaluate(node.right, values));
  if (node.op === 'or') return boolean(left) || boolean(evaluate(node.right, values));
  return compare(node.op, left, evaluate(node.right, values));
}

function evaluateOdk(source, values) {
  const document = window.document.implementation.createDocument(null, 'form');
  for (const field of fields) {
    if (values[field] === null) continue;
    const element = document.createElement(field);
    element.textContent = values[field];
    document.documentElement.append(element);
  }
  const evaluator = new XFormsXPathEvaluator({ domAdapter: DEFAULT_DOM_ADAPTER, rootNode: document, itextTranslationsByLanguage: new Map(),
    secondaryInstancesById: new Map() });
  return evaluator.evaluateBoolean(source, { contextNode: document.documentElement });
}

const packageVersion = name => JSON.parse(readFileSync(packages.resolve(`${name}/package.json`), 'utf8')).version;
const cases = 200;
const coverage = {};
const disagreements = [];
let empty = 0;
let missing = 0;
for (let index = 1; index <= cases; index++) {
  const ast = expression(index % 3);
  const values = Object.fromEntries(fields.map(field => [field, pick(instanceValues)]));
  const source = xpath(ast, coverage);
  const accessed = fields.filter(field => source.includes(`/form/${field}`));
  empty += Number(accessed.some(field => values[field] === ''));
  missing += Number(accessed.some(field => values[field] === null));
  const tiny = boolean(evaluate(ast, values));
  let odk;
  try {
    odk = evaluateOdk(source, values);
  } catch (error) {
    odk = { error: error.stack?.split('\n').slice(0, 4).join('\n') ?? String(error) };
  }
  if (tiny !== odk) disagreements.push({ index, source, values, tiny, odk });
}
assert([...comparisons, ...booleanOps].every(op => coverage[op] > 0));
assert(empty && missing);
const xpathPackage = new URL('../package.json', pathToFileURL(xpathEntry));
console.log(JSON.stringify({ seed, cases, agreements: cases - disagreements.length, disagreements: disagreements.length,
  referencedEmpty: empty, referencedMissing: missing, coverage, node: process.version,
  odk: JSON.parse(readFileSync(xpathPackage, 'utf8')).version, jsdom: packageVersion('jsdom') }));
for (const disagreement of disagreements) console.log(JSON.stringify(disagreement));
window.close();
assert(disagreements.every(({ odk }) => typeof odk === 'boolean'), 'ODK must return a boolean for each case');
