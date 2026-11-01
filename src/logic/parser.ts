import {
  All,
  And,
  Atom,
  C,
  Eq,
  Exists,
  Iff,
  Impl,
  Not,
  Or,
  V,
} from './ast';
import type { Formula, Term } from './ast';
import { tokenize } from './lexer';
import type { Token } from './lexer';

export interface ParseIssue {
  message: string;
  start: number;
  end: number;
}

export interface ParseResult {
  formula: Formula | null;
  /** Problems that stop the formula from being usable. */
  issues: ParseIssue[];
  /** Things worth telling the reader, but not errors. */
  hints: ParseIssue[];
}

class ParserError extends Error {
  constructor(
    message: string,
    readonly start: number,
    readonly end: number,
  ) {
    super(message);
  }
}

class Parser {
  private index = 0;
  readonly hints: ParseIssue[] = [];

  constructor(private readonly tokens: Token[]) {}

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.index + offset, this.tokens.length - 1)];
  }

  private next(): Token {
    const token = this.tokens[this.index];
    if (token.kind !== 'eof') this.index += 1;
    return token;
  }

  private expect(kind: Token['kind'], what: string): Token {
    const token = this.peek();
    if (token.kind !== kind) {
      throw new ParserError(`I expected ${what} here.`, token.start, token.end);
    }
    return this.next();
  }

  parseTop(): Formula {
    const formula = this.parseIff();
    const token = this.peek();
    if (token.kind !== 'eof') {
      throw new ParserError(`Unexpected ${describeToken(token)} after the end of the formula.`, token.start, token.end);
    }
    return formula;
  }

  private parseIff(): Formula {
    let left = this.parseImpl();
    while (this.peek().kind === 'iff') {
      this.next();
      const right = this.parseImpl();
      left = Iff(left, right);
    }
    return left;
  }

  private parseImpl(): Formula {
    const left = this.parseOr();
    if (this.peek().kind === 'impl') {
      this.next();
      const right = this.parseImpl();
      return Impl(left, right);
    }
    return left;
  }

  private parseOr(): Formula {
    let left = this.parseAnd();
    while (this.peek().kind === 'or') {
      this.next();
      const right = this.parseAnd();
      left = Or(left, right);
    }
    return left;
  }

  private parseAnd(): Formula {
    let left = this.parseEquality();
    while (this.peek().kind === 'and') {
      this.next();
      const right = this.parseEquality();
      left = And(left, right);
    }
    return left;
  }

  /** `socrates = plato` — equality between names, binding tighter than the connectives. */
  private parseEquality(): Formula {
    const left = this.parseUnary();
    if (this.peek().kind !== 'eq') return left;
    this.next();
    const right = this.parseUnary();
    return Eq(asName(left), asName(right));
  }

  private parseUnary(): Formula {
    const token = this.peek();
    if (token.kind === 'not') {
      this.next();
      return Not(this.parseUnary());
    }
    if (token.kind === 'forall' || token.kind === 'exists') {
      this.next();
      const variable = this.peek();
      if (variable.kind !== 'ident') {
        throw new ParserError('I expected a variable name after the quantifier.', variable.start, variable.end);
      }
      this.next();
      if (this.peek().kind === 'dot') this.next();
      const before = this.peek();
      const body = this.parseUnary();
      if (body.kind === 'atom' && isBinaryConnective(this.peek().kind) && before.kind !== 'lparen') {
        this.hints.push({
          message:
            'A quantifier covers only the next name or brackets. If you meant it to cover the whole sentence, put brackets around the rest.',
          start: token.start,
          end: token.end,
        });
      }
      return token.kind === 'forall' ? All(variable.text, body) : Exists(variable.text, body);
    }
    return this.parsePrimary();
  }

  private parsePrimary(): Formula {
    const token = this.peek();
    if (token.kind === 'lparen') {
      this.next();
      const inner = this.parseIff();
      this.expect('rparen', 'a closing bracket');
      return inner;
    }
    if (token.kind === 'ident') {
      this.next();
      if (this.peek().kind === 'lparen') {
        this.next();
        const args: Term[] = [];
        if (this.peek().kind !== 'rparen') {
          for (;;) {
            const arg = this.expect('ident', 'a name');
            if (this.peek().kind === 'lparen') {
              throw new ParserError(
                `Function symbols such as ${arg.text} aren't supported. Use a name or a property instead.`,
                arg.start,
                this.peek().end,
              );
            }
            args.push(C(arg.text));
            if (this.peek().kind === 'comma') {
              this.next();
              continue;
            }
            break;
          }
        }
        this.expect('rparen', 'a closing bracket');
        return Atom(token.text, args);
      }
      // A bare name is read as a statement about nothing, which is almost always
      // a slip; say so rather than pretending it is a sentence.
      this.hints.push({
        message: `“${token.text}” has no brackets after it, so I read it as a statement with no subject. Did you mean something like ${token.text}(x)?`,
        start: token.start,
        end: token.end,
      });
      return Atom(token.text, []);
    }
    throw new ParserError(
      `I expected a sentence here but found ${describeToken(token)}.`,
      token.start,
      token.end,
    );
  }
}

function describeToken(token: Token): string {
  if (token.kind === 'eof') return 'the end of the line';
  return JSON.stringify(token.text);
}

function isBinaryConnective(kind: Token['kind']): boolean {
  return kind === 'and' || kind === 'or' || kind === 'impl' || kind === 'iff';
}

/** Collapse a zero-place atom back into a name, for the two sides of `=`. */
function asName(f: Formula): Term {
  if (f.kind === 'atom' && f.args.length === 0) return C(f.pred);
  throw new ParserError('Both sides of “=” must be names.', 0, 0);
}

/**
 * Turn identifiers into bound variables where a quantifier binds them.
 * Anything left over is a named individual.
 */
function bindVariables(f: Formula, bound: Set<string>): Formula {
  switch (f.kind) {
    case 'atom':
      return {
        ...f,
        args: f.args.map((t) => (t.kind === 'const' && bound.has(t.name) ? V(t.name) : t)),
      };
    case 'not':
      return Not(bindVariables(f.f, bound));
    case 'and':
      return And(bindVariables(f.l, bound), bindVariables(f.r, bound));
    case 'or':
      return Or(bindVariables(f.l, bound), bindVariables(f.r, bound));
    case 'impl':
      return Impl(bindVariables(f.l, bound), bindVariables(f.r, bound));
    case 'iff':
      return Iff(bindVariables(f.l, bound), bindVariables(f.r, bound));
    case 'all':
    case 'exists': {
      const inner = new Set(bound);
      inner.add(f.v);
      const body = bindVariables(f.f, inner);
      return f.kind === 'all' ? All(f.v, body) : Exists(f.v, body);
    }
  }
}

function collectUnboundLookalikes(f: Formula, acc: Set<string>): void {
  const visitTerm = (t: Term): void => {
    if (t.kind === 'const' && /^[xyzuvw]\d*$/.test(t.name)) acc.add(t.name);
    if (t.kind === 'fn') t.args.forEach(visitTerm);
  };
  switch (f.kind) {
    case 'atom':
      f.args.forEach(visitTerm);
      return;
    case 'not':
      collectUnboundLookalikes(f.f, acc);
      return;
    case 'and':
    case 'or':
    case 'impl':
    case 'iff':
      collectUnboundLookalikes(f.l, acc);
      collectUnboundLookalikes(f.r, acc);
      return;
    case 'all':
    case 'exists':
      collectUnboundLookalikes(f.f, acc);
      return;
  }
}

export function parseFormula(source: string): ParseResult {
  const { tokens, issues: lexIssues } = tokenize(source);
  if (lexIssues.length > 0) return { formula: null, issues: lexIssues, hints: [] };

  const parser = new Parser(tokens);
  try {
    const raw = parser.parseTop();
    const formula = bindVariables(raw, new Set());
    const hints = [...parser.hints];
    const lookalikes = new Set<string>();
    collectUnboundLookalikes(formula, lookalikes);
    for (const name of lookalikes) {
      hints.push({
        message: `“${name}” looks like a variable but nothing binds it, so I read it as a name. Add a quantifier, or use a name like socrates.`,
        start: 0,
        end: source.length,
      });
    }
    return { formula, issues: [], hints };
  } catch (error) {
    if (error instanceof ParserError) {
      return { formula: null, issues: [{ message: error.message, start: error.start, end: error.end }], hints: [] };
    }
    throw error;
  }
}
