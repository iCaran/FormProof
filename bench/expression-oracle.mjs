import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import fc from 'fast-check';
import { Empty, Inactive, evaluateExpression, parseExpression, printExpression } from '../packages/core/src/index.mjs';
import { pairs, seed } from '../tests/fixtures/expression.mjs';

const packages = createRequire(new URL('../node_modules/u5-expression/package.json', import.meta.url));
const { JSDOM } = packages('jsdom');
const { window } = new JSDOM('<form/>', { contentType: 'text/xml' });
for (const name of ['document', 'Document', 'Element', 'Node', 'XPathResult']) globalThis[name] = window[name];
const entry = packages.resolve('@getodk/xpath');
globalThis.__dirname = dirname(entry);
globalThis.module = { exports: {} };
const { DEFAULT_DOM_ADAPTER, XFormsXPathEvaluator } = await import(pathToFileURL(entry)).finally(() => {
  delete globalThis.__dirname;
  delete globalThis.module;
});

function compare(source, answers, xmlAnswers = answers) {
  const xpath = source.replace(/\$\{([A-Za-z_][A-Za-z_0-9]*)\}/gu, '/form/$1');
  const document = window.document.implementation.createDocument(null, 'form');
  for (const [name, answer] of Object.entries(xmlAnswers)) {
    const element = document.createElement(name);
    element.textContent = String(answer);
    document.documentElement.append(element);
  }
  const evaluator = new XFormsXPathEvaluator({ domAdapter: DEFAULT_DOM_ADAPTER, rootNode: document,
    itextTranslationsByLanguage: new Map(), secondaryInstancesById: new Map() });
  const odk = evaluator.evaluateBoolean(xpath, { contextNode: document.querySelector('value') ?? document.documentElement });
  try {
    const ast = parseExpression(source, 'constraint');
    return { odk, core: evaluateExpression(ast, new Map(Object.entries(answers)), answers.value) };
  } catch (error) {
    return { odk, core: error.message };
  }
}

const runs = 5000;
const disagreements = [];
for (const [index, [ast, answers]] of fc.sample(pairs, { seed, numRuns: runs }).entries()) {
  const source = printExpression(ast);
  const result = compare(source, answers);
  if (result.odk !== result.core) disagreements.push({ index: index + 1, source, answers, ...result });
}
const boundaries = [
  ['${age} != 0', { age: Empty }, { age: '' }], ['not(${age} = 0)', { age: Inactive }, {}],
  ["${route} != 'yes'", { route: Empty }, { route: '' }], ["${route} = '2'", { route: '02' }],
  ['${age} = 100', { age: '1e2' }], ["${age} < '0x10'", { age: 2 }],
  ['${age} = ${score}', { age: 2, score: 2 }],
];
console.log(JSON.stringify({ seed, randomPairs: runs, agreements: runs - disagreements.length,
  disagreements: disagreements.length, boundaryCases: boundaries.length }));
for (const result of disagreements) console.log(JSON.stringify(result));
for (const [index, [source, answers, xmlAnswers = answers]] of boundaries.entries()) {
  const result = compare(source, answers, xmlAnswers);
  console.log(JSON.stringify({ boundary: index + 1, source, xmlAnswers, ...result }));
  assert.equal(typeof result.core, 'string', 'Boundary operand must be rejected');
}
for (const [field, answered] of [['age', 0], ['route', 'yes']]) {
  for (const [answer, expected] of [[answered, [false, true]], [Empty, [true, false]], [Inactive, [false, false]]]) {
    const xmlAnswers = answer === Inactive ? {} : { [field]: answer === Empty ? '' : answer };
    for (const [index, operator] of ['=', '!='].entries()) {
      const source = '${' + field + '} ' + operator + " ''";
      const result = compare(source, { [field]: answer }, xmlAnswers);
      assert.equal(result.odk, expected[index], source + ' with ' + String(answer));
      assert.equal(result.core, result.odk, source + ' with ' + String(answer));
    }
  }
}
console.log('Blank guards: 12 comparisons agreed with ODK XPath');
window.close();
assert.deepEqual(disagreements, [], 'Admitted expressions must agree with ODK');
