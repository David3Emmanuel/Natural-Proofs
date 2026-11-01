import { EQ } from './ast';
import type { Formula } from './ast';

const PRECEDENCE: Record<Formula['kind'], number> = {
  iff: 1,
  impl: 2,
  or: 3,
  and: 4,
  not: 5,
  atom: 6,
  all: 6,
  exists: 6,
};

const ASCII: Record<string, string> = {
  '∀': 'all ',
  '∃': 'exists ',
  '¬': '~',
  '∧': '&',
  '∨': '|',
  '→': '->',
  '↔': '<->',
};

function symbol(unicode: string, ascii: boolean): string {
  return ascii ? (ASCII[unicode] ?? unicode) : unicode;
}

export interface PrettyOptions {
  ascii?: boolean;
  /** How a predicate should be written. Defaults to its internal symbol. */
  label?: (predicate: string) => string;
  /** How a named individual should be written. Defaults to its internal symbol. */
  name?: (constant: string) => string;
}

/** Render a formula with only the brackets the reading needs. */
export function pretty(f: Formula, opts: PrettyOptions = {}): string {
  return render(f, 0, opts);
}

function render(f: Formula, parentPrecedence: number, opts: PrettyOptions): string {
  const ascii = opts.ascii ?? false;
  const precedence = PRECEDENCE[f.kind];
  let text: string;
  switch (f.kind) {
    case 'atom': {
      const name = opts.label?.(f.pred) ?? f.pred;
      text =
        f.args.length === 0
          ? name
          : f.pred === EQ
            ? `${renderTerm(f.args[0], opts)} ${symbol('=', ascii)} ${renderTerm(f.args[1], opts)}`
            : `${name}(${f.args.map((arg) => renderTerm(arg, opts)).join(', ')})`;
      break;
    }
    case 'not':
      text = `${symbol('¬', ascii)}${render(f.f, PRECEDENCE.not, opts)}`;
      break;
    case 'and':
      text = `${render(f.l, PRECEDENCE.and, opts)} ${symbol('∧', ascii)} ${render(f.r, PRECEDENCE.and, opts)}`;
      break;
    case 'or':
      text = `${render(f.l, PRECEDENCE.or, opts)} ${symbol('∨', ascii)} ${render(f.r, PRECEDENCE.or, opts)}`;
      break;
    case 'impl':
      text = `${render(f.l, PRECEDENCE.impl + 1, opts)} ${symbol('→', ascii)} ${render(f.r, PRECEDENCE.impl, opts)}`;
      break;
    case 'iff':
      text = `${render(f.l, PRECEDENCE.iff + 1, opts)} ${symbol('↔', ascii)} ${render(f.r, PRECEDENCE.iff + 1, opts)}`;
      break;
    case 'all':
    case 'exists': {
      const quantifier = f.kind === 'all' ? symbol('∀', ascii) : symbol('∃', ascii);
      const separator = ascii ? ' ' : '';
      const body = render(f.f, PRECEDENCE.not, opts);
      text = `${quantifier}${separator}${f.v}${ascii ? ' ' : '.'}${body}`;
      break;
    }
  }
  return precedence < parentPrecedence ? `(${text})` : text;
}

export function renderTerm(t: import('./ast').Term, opts: PrettyOptions = {}): string {
  if (t.kind === 'var') return t.name;
  if (t.kind === 'const') return opts.name?.(t.name) ?? t.name;
  return `${t.name}(${t.args.map((arg) => renderTerm(arg, opts)).join(', ')})`;
}

/** The stable, readable form used as a key when two formulas must be compared as text. */
export function canonical(f: Formula): string {
  return pretty(f, { ascii: true }).replace(/\s+/g, ' ').trim();
}
