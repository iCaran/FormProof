export const Empty = Symbol('empty');
export const Inactive = Symbol('inactive');
export const Unassigned = Symbol('unassigned');
export type Answer = number | string | typeof Empty | typeof Inactive | typeof Unassigned;
type Operator = '=' | '!=' | '<' | '<=' | '>' | '>=';
type Binary = 'and' | 'or';
export type Expression =
  | { kind: 'true' }
  | { kind: 'compare'; source: string | null; operator: Operator; constant: number | string }
  | { kind: 'not'; operand: Expression }
  | { kind: Binary; left: Expression; right: Expression };

export class ExpressionSyntaxError extends SyntaxError {
  readonly start: number;
  readonly end: number;

  constructor(message: string, start: number, end: number) {
    super(`${message} at offset ${start}`);
    this.start = start;
    this.end = end;
  }
}

const maxLength = 8192;
const maxTokens = 512;
const maxDepth = 64;
const maxInteger = 999_999_999;
const identifier = /^[A-Za-z_][A-Za-z_0-9]*$/u;
const integer = /^(?:0|-?[1-9][0-9]{0,8})$/u;
const code = (text: string) => identifier.test(text) && text !== 'Infinity';
export const isFieldName = (text: string) => identifier.test(text);
export { code as isChoiceCode, maxInteger };

// Offsets are zero-based, half-open UTF-16 positions in the original cell.
export function* lexExpression(source: string) {
  if (source.length > maxLength) {
    throw new ExpressionSyntaxError('Expression exceeds character limit', maxLength, source.length);
  }
  const whitespace = /[ \t\r\n]*/y;
  const token = /\$\{[^}]*\}|"[^"]*"|'[^']*'|!=|<=|>=|[=<>.()]|-?[0-9][0-9A-Za-z_.]*|[A-Za-z_][A-Za-z_0-9]*/y;
  let offset = 0;
  for (let count = 0; ; count++) {
    whitespace.lastIndex = offset;
    whitespace.exec(source);
    const start = whitespace.lastIndex;
    if (start === source.length) return { text: '', start, end: start };
    token.lastIndex = start;
    const match = token.exec(source);
    if (!match) throw new ExpressionSyntaxError('Unexpected character', start, start + 1);
    offset = token.lastIndex;
    if (count === maxTokens) throw new ExpressionSyntaxError('Expression exceeds token limit', start, offset);
    yield { text: match[0], start, end: offset };
  }
}

export function parseExpression(source: string, context: 'relevance' | 'constraint' = 'relevance'): Expression {
  const tokens = lexExpression(source);
  let current = tokens.next().value;
  const fail = (message: string): never => {
    throw new ExpressionSyntaxError(message, current.start, current.end);
  };
  function take() {
    if (current.text) current = tokens.next().value;
  }
  function consume(text: string) {
    if (current.text !== text) fail(`Expected "${text}"`);
    take();
  }
  function comparison(): Expression {
    const source = current;
    const name = source.text.slice(2, -1);
    if (source.text === '.') {
      if (context !== 'constraint') fail('Dot requires a question constraint');
    } else if (!source.text.startsWith('${') || !identifier.test(name)) {
      fail('Expected a question reference');
    }
    take();
    const operator = current.text;
    if (operator !== '=' && operator !== '!=' && operator !== '<' &&
        operator !== '<=' && operator !== '>' && operator !== '>=') {
      return fail('Expected a comparison operator');
    }
    take();
    const literal = current.text;
    const quoted = literal.startsWith("'") || literal.startsWith('"');
    const constant = quoted ? literal.slice(1, -1) : Number(literal);
    if (typeof constant === 'string') {
      if (constant !== '' && !code(constant)) fail('Expected a choice code');
      if (operator !== '=' && operator !== '!=') fail('Choice codes require "=" or "!="');
    } else if (!integer.test(literal)) {
      fail('Expected a canonical integer within the FP-1 range');
    }
    take();
    return { kind: 'compare', source: source.text === '.' ? null : name, operator, constant };
  }
  function predicate(depth: number): Expression {
    const negated = current.text === 'not';
    if (!negated && current.text !== '(') return comparison();
    if (depth === maxDepth) fail('Expression exceeds nesting limit');
    if (negated) take();
    consume('(');
    const operand = chain('or', depth + 1);
    consume(')');
    return negated ? { kind: 'not', operand } : operand;
  }
  function chain(kind: Binary, depth: number): Expression {
    const next = kind === 'or' ? () => chain('and', depth) : () => predicate(depth);
    let left = next();
    while (current.text === kind) {
      take();
      left = { kind, left, right: next() };
    }
    return left;
  }
  if (!current.text) return { kind: 'true' };
  const expression = chain('or', 0);
  if (current.text) fail('Unexpected trailing token');
  return expression;
}

export function printExpression(expression: Expression): string {
  return print(expression, 0);
}

function print(expression: Expression, parentPrecedence: number): string {
  switch (expression.kind) {
    case 'true': return '';
    case 'compare': {
      const source = expression.source === null ? '.' : '${' + expression.source + '}';
      const constant = typeof expression.constant === 'string' ? `'${expression.constant}'` : expression.constant;
      return `${source}${expression.operator}${constant}`;
    }
    case 'not': return `not(${print(expression.operand, 0)})`;
    default: {
      const precedence = expression.kind === 'and' ? 2 : 1;
      const left = print(expression.left, precedence);
      const right = print(expression.right, precedence + 1);
      // Separate adjacent words and integers while keeping the printed cell within the input limits.
      const before = /[0-9]$/u.test(left) ? ' ' : '';
      const after = right.startsWith('not') ? ' ' : '';
      const text = `${left}${before}${expression.kind}${after}${right}`;
      return precedence < parentPrecedence ? `(${text})` : text;
    }
  }
}

export function evaluateExpression(
  expression: Expression, answers: ReadonlyMap<string, Answer>, current: Answer = Unassigned,
): boolean {
  switch (expression.kind) {
    case 'true': return true;
    case 'not': return !evaluateExpression(expression.operand, answers, current);
    case 'and':
    case 'or': {
      // An unavailable operand stays unavailable even on a branch Boolean logic could skip.
      const left = evaluateExpression(expression.left, answers, current);
      const right = evaluateExpression(expression.right, answers, current);
      return expression.kind === 'and' ? left && right : left || right;
    }
    case 'compare': {
      const { source, constant, operator } = expression;
      const answer = source === null ? current : answers.get(source);
      const label = source ?? '.';
      if (answer === undefined) throw new RangeError(`Unbound question ${label}`);
      if (constant === '' && (operator === '=' || operator === '!=')) {
        // A missing XPath node matches neither equality operator.
        if (answer === Inactive) return false;
        if (answer === Empty) return operator === '=';
        if (typeof answer === 'number' && Number.isInteger(answer) && Math.abs(answer) <= maxInteger) {
          return operator === '!=';
        }
      }
      if (typeof answer === 'symbol') throw new RangeError(`Answer for ${label} is ${answer.description}`);
      if (typeof answer === 'string' && typeof constant === 'string' && code(answer) &&
          (operator === '=' || operator === '!=')) {
        return operator === '=' ? answer === constant : answer !== constant;
      }
      if (typeof answer !== 'number' || typeof constant !== 'number' ||
          !Number.isInteger(answer) || Math.abs(answer) > maxInteger) {
        throw new TypeError(`Answer for ${label} is outside the comparison's FP-1 type`);
      }
      switch (operator) {
        case '=': return answer === constant;
        case '!=': return answer !== constant;
        case '<': return answer < constant;
        case '<=': return answer <= constant;
        case '>': return answer > constant;
        case '>=': return answer >= constant;
      }
    }
  }
}
