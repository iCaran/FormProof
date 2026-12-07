import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { filesUnder, root } from './files.mjs';

const codePath = /\.[cm]?[jt]sx?$/i;
const testPath = /(?:^|\/)(?:tests?|__tests__)(?:\/|$)|\.(?:test|spec)\./i;
const selectors = new Set(['skip', 'only', 'todo', 'xdescribe', 'xit', 'xtest', 'fdescribe', 'fit']);
const shortcutSelectors = new Set(['xdescribe', 'xit', 'xtest', 'fdescribe', 'fit']);
const dynamicCode = new Set(['eval', 'Function']);
const equality = new Set([
  'equal', 'equals', 'strictEqual', 'deepEqual', 'deepStrictEqual',
  'notEqual', 'notStrictEqual', 'notDeepEqual', 'notDeepStrictEqual',
  'toBe', 'toEqual', 'toStrictEqual', 'toMatchObject', 'toHaveProperty',
  'toMatchSnapshot', 'toMatchInlineSnapshot',
]);

function unwrap(node) {
  while (node && (
    ts.isParenthesizedExpression(node) || ts.isAsExpression(node) ||
    ts.isTypeAssertionExpression(node) || ts.isNonNullExpression(node) ||
    ts.isSatisfiesExpression(node)
  )) node = node.expression;
  return node;
}

function member(node, constants) {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node)) return staticText(node.argumentExpression, constants);
}

function staticText(node, constants, seen = new Set()) {
  node = unwrap(node);
  if (!node) return;
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isIdentifier(node)) {
    const values = constants?.get(node.text);
    if (values?.length === 1 && !seen.has(node.text)) {
      return staticText(values[0], constants, new Set([...seen, node.text]));
    }
  }
  if (ts.isComputedPropertyName(node)) return staticText(node.expression, constants, seen);
  if (ts.isTemplateExpression(node)) {
    let value = node.head.text;
    for (const span of node.templateSpans) {
      const part = staticText(span.expression, constants, seen);
      if (part === undefined) return;
      value += part + span.literal.text;
    }
    return value;
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = staticText(node.left, constants, seen);
    const right = staticText(node.right, constants, seen);
    if (left !== undefined && right !== undefined) return left + right;
  }
}

function propertyName(node, constants) {
  return ts.isIdentifier(node) ? node.text : staticText(node, constants);
}

function isLiteral(node, constants, seen = new Set()) {
  node = unwrap(node);
  if (!node) return false;
  if (ts.isIdentifier(node)) {
    if (['undefined', 'NaN', 'Infinity'].includes(node.text)) return true;
    if (seen.has(node.text)) return false;
    return (constants.get(node.text) ?? []).some(
      (value) => isLiteral(value, constants, new Set([...seen, node.text])),
    );
  }
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.every((element) => isLiteral(element, constants, seen));
  }
  if (ts.isObjectLiteralExpression(node)) {
    return node.properties.every((property) => ts.isPropertyAssignment(property) &&
      !ts.isComputedPropertyName(property.name) && isLiteral(property.initializer, constants, seen));
  }
  if (ts.isPrefixUnaryExpression(node)) return isLiteral(node.operand, constants, seen);
  if (ts.isBinaryExpression(node) &&
    node.operatorToken.kind >= ts.SyntaxKind.FirstBinaryOperator &&
    node.operatorToken.kind < ts.SyntaxKind.FirstAssignment) {
    return isLiteral(node.left, constants, seen) && isLiteral(node.right, constants, seen);
  }
  return ts.isStringLiteralLike(node) || ts.isNumericLiteral(node) || ts.isBigIntLiteral(node) ||
    [ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.NullKeyword].includes(node.kind);
}

function localImport(node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier;
  if (ts.isCallExpression(node) && (
    node.expression.kind === ts.SyntaxKind.ImportKeyword ||
    (ts.isIdentifier(node.expression) && node.expression.text === 'require')
  )) return node.arguments[0];
}

export function inspect(path, source) {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const findings = [];
  const inTest = testPath.test(path);
  const inCore = path.startsWith('packages/core/');
  const inSource = /(?:^|\/)src\//.test(path);
  const report = (offset, message) => {
    const { line, character } = file.getLineAndCharacterOfPosition(offset);
    findings.push(`${path}:${line + 1}:${character + 1}: ${message}`);
  };

  for (const diagnostic of file.parseDiagnostics) {
    report(diagnostic.start, ts.flattenDiagnosticMessageText(diagnostic.messageText, ' '));
  }
  if (inSource) {
    for (const match of source.matchAll(/\bTODO\b/gi)) report(match.index, 'TODO marker in src');
  }

  const constants = new Map();
  const assertAliases = new Map();
  const collect = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer &&
      (node.parent.flags & ts.NodeFlags.Const)) {
      const entries = constants.get(node.name.text) ?? [];
      constants.set(node.name.text, [...entries, node.initializer]);
    }
    if (inTest && ts.isImportDeclaration(node) &&
      ['node:assert', 'node:assert/strict', 'assert', 'assert/strict'].includes(node.moduleSpecifier.text)) {
      const imports = node.importClause?.namedBindings;
      if (imports && ts.isNamedImports(imports)) {
        for (const { propertyName, name } of imports.elements) {
          assertAliases.set(name.text, (propertyName ?? name).text);
        }
      }
    }
    ts.forEachChild(node, collect);
  };
  collect(file);

  function visit(node) {
    const selected = member(node, constants);
    const name = ts.isIdentifier(node) ? node.text : selected;
    const position = node.getStart(file);
    const parent = node.parent;
    const isMemberName = parent && ts.isPropertyAccessExpression(parent) && parent.name === node;

    if ((selectors.has(selected) && (selected !== 'todo' || inTest)) ||
      (shortcutSelectors.has(name) && !isMemberName)) {
      report(position, `Disabled or focused test selector: ${name}`);
    }
    if (ts.isBindingElement(node) || ts.isImportSpecifier(node)) {
      const binding = propertyName(node.propertyName ?? node.name, constants);
      if (selectors.has(binding) && (binding !== 'todo' || inTest)) {
        report(position, `Disabled or focused test selector: ${binding}`);
      }
      if (dynamicCode.has(binding)) report(position, `Dynamic code reference: ${binding}`);
    }
    if (inTest && (ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node))) {
      const option = propertyName(node.name, constants);
      if (selectors.has(option) && (!ts.isPropertyAssignment(node) ||
        unwrap(node.initializer).kind !== ts.SyntaxKind.FalseKeyword)) {
        report(position, `Disabled or focused test option: ${option}`);
      }
    }
    if (name && dynamicCode.has(name) && !isMemberName) {
      report(position, `Dynamic code reference: ${name}`);
    }
    if (inCore && ['Math', 'Date'].includes(name) && !isMemberName) {
      const method = parent && parent.expression === node ? member(parent, constants) : undefined;
      if (!method || (name === 'Math' && method === 'random') || (name === 'Date' && method === 'now')) {
        report(position, `Use deterministic inputs in core (${name}${method ? '.' + method : ''})`);
      }
    }

    if (ts.isCallExpression(node)) {
      const callee = unwrap(node.expression);
      const called = ts.isIdentifier(callee)
        ? (assertAliases.get(callee.text) ?? callee.text)
        : member(callee, constants);
      const receiver = callee.expression && unwrap(callee.expression);
      const matcher = receiver && (!ts.isIdentifier(receiver) || receiver.text !== 'assert');
      if (called === 'expect' && isLiteral(node.arguments[0], constants)) {
        report(position, 'expect() must observe a real result');
      }
      if (inTest && equality.has(called)) {
        const isExpectMatcher = called.startsWith('to') && matcher;
        const expected = node.arguments[isExpectMatcher ? 0 : 1];
        if (called.includes('Snapshot') || isLiteral(expected, constants) ||
          (!isExpectMatcher && isLiteral(node.arguments[0], constants))) {
          report(position, 'Hard-coded expected output; use a locked fixture or an independent oracle');
        }
      }
    }

    if (inSource) {
      const specifier = localImport(node);
      const target = specifier && staticText(specifier, constants);
      if (target?.split('/').some((part) => part === 'tests' || part === '__tests__')) {
        report(position, 'Workspace source imports test code or fixtures');
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return findings;
}

function main() {
  const paths = filesUnder('').filter((path) => codePath.test(path) || path === '.githooks/commit-msg');
  const findings = paths.flatMap((path) => inspect(path, readFileSync(join(root, path), 'utf8')));
  if (findings.length) {
    console.error(findings.join('\n'));
    process.exitCode = 1;
  } else {
    console.log(`no-cheat: checked ${paths.length} source files`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
