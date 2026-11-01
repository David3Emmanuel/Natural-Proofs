/** Tokeniser for the formula syntax. Positions are UTF-16 offsets into the source. */

export type TokenKind =
  | 'ident'
  | 'lparen'
  | 'rparen'
  | 'comma'
  | 'dot'
  | 'forall'
  | 'exists'
  | 'not'
  | 'and'
  | 'or'
  | 'impl'
  | 'iff'
  | 'eq'
  | 'eof';

export interface Token {
  kind: TokenKind;
  text: string;
  start: number;
  end: number;
}

export interface LexIssue {
  message: string;
  start: number;
  end: number;
}

const KEYWORDS: Record<string, TokenKind> = {
  all: 'forall',
  forall: 'forall',
  exists: 'exists',
  and: 'and',
  or: 'or',
  not: 'not',
  iff: 'iff',
  implies: 'impl',
};

const SYMBOLS: Array<[string, TokenKind]> = [
  ['<->', 'iff'],
  ['↔', 'iff'],
  ['⟷', 'iff'],
  ['->', 'impl'],
  ['→', 'impl'],
  ['⟶', 'impl'],
  ['∀', 'forall'],
  ['∃', 'exists'],
  ['¬', 'not'],
  ['~', 'not'],
  ['!', 'not'],
  ['∧', 'and'],
  ['&', 'and'],
  ['∨', 'or'],
  ['|', 'or'],
  ['=', 'eq'],
  ['(', 'lparen'],
  ['[', 'lparen'],
  [')', 'rparen'],
  [']', 'rparen'],
  [',', 'comma'],
  ['.', 'dot'],
];

export function tokenize(source: string): { tokens: Token[]; issues: LexIssue[] } {
  const tokens: Token[] = [];
  const issues: LexIssue[] = [];
  let i = 0;

  while (i < source.length) {
    const ch = source[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i += 1;
      continue;
    }
    if (ch === '#') {
      while (i < source.length && source[i] !== '\n') i += 1;
      continue;
    }

    const identStart = i;
    if (/[A-Za-z_]/.test(ch)) {
      i += 1;
      while (i < source.length && /[A-Za-z0-9_']/.test(source[i])) i += 1;
      const text = source.slice(identStart, i);
      const keyword = KEYWORDS[text.toLowerCase()];
      tokens.push({ kind: keyword ?? 'ident', text, start: identStart, end: i });
      continue;
    }

    let matched = false;
    for (const [lexeme, kind] of SYMBOLS) {
      if (source.startsWith(lexeme, i)) {
        tokens.push({ kind, text: lexeme, start: i, end: i + lexeme.length });
        i += lexeme.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    issues.push({
      message: `I don't recognise the character ${JSON.stringify(ch)}.`,
      start: i,
      end: i + 1,
    });
    i += 1;
  }

  tokens.push({ kind: 'eof', text: '', start: source.length, end: source.length });
  return { tokens, issues };
}
