/**
 * The formula language.
 *
 * Terms are variables, named individuals (constants) and function applications.
 * The surface syntax does not offer function symbols; they appear only inside the
 * prover, where skolemisation introduces them.
 */

export type Term =
  | { kind: 'var'; name: string }
  | { kind: 'const'; name: string }
  | { kind: 'fn'; name: string; args: Term[] };

export type Formula =
  | { kind: 'atom'; pred: string; args: Term[] }
  | { kind: 'not'; f: Formula }
  | { kind: 'and'; l: Formula; r: Formula }
  | { kind: 'or'; l: Formula; r: Formula }
  | { kind: 'impl'; l: Formula; r: Formula }
  | { kind: 'iff'; l: Formula; r: Formula }
  | { kind: 'all'; v: string; f: Formula }
  | { kind: 'exists'; v: string; f: Formula };

/** Equality is represented as an ordinary two-place predicate with this symbol. */
export const EQ = '=';

export const V = (name: string): Term => ({ kind: 'var', name });
export const C = (name: string): Term => ({ kind: 'const', name });
export const Fn = (name: string, args: Term[]): Term => ({ kind: 'fn', name, args });

export const Atom = (pred: string, args: Term[]): Formula => ({ kind: 'atom', pred, args });
export const Eq = (a: Term, b: Term): Formula => ({ kind: 'atom', pred: EQ, args: [a, b] });
export const Not = (f: Formula): Formula => ({ kind: 'not', f });
export const And = (l: Formula, r: Formula): Formula => ({ kind: 'and', l, r });
export const Or = (l: Formula, r: Formula): Formula => ({ kind: 'or', l, r });
export const Impl = (l: Formula, r: Formula): Formula => ({ kind: 'impl', l, r });
export const Iff = (l: Formula, r: Formula): Formula => ({ kind: 'iff', l, r });
export const All = (v: string, f: Formula): Formula => ({ kind: 'all', v, f });
export const Exists = (v: string, f: Formula): Formula => ({ kind: 'exists', v, f });

export function isEq(f: Formula): boolean {
  return f.kind === 'atom' && f.pred === EQ;
}

export function termKey(t: Term): string {
  switch (t.kind) {
    case 'var':
      return `?${t.name}`;
    case 'const':
      return t.name;
    case 'fn':
      return `${t.name}(${t.args.map(termKey).join(',')})`;
  }
}

export function sameTerm(a: Term, b: Term): boolean {
  return termKey(a) === termKey(b);
}

export function sameFormula(a: Formula, b: Formula): boolean {
  return formulaKey(a) === formulaKey(b);
}

/**
 * A structural key. Variable names are significant: two formulas that differ only
 * in their bound variable names are *not* keyed equal, which is what duplicate
 * detection wants (the same sentence formalised twice should key equal).
 */
export function formulaKey(f: Formula): string {
  switch (f.kind) {
    case 'atom':
      return `${f.pred}(${f.args.map(termKey).join(',')})`;
    case 'not':
      return `¬${formulaKey(f.f)}`;
    case 'and':
      return `(${formulaKey(f.l)}∧${formulaKey(f.r)})`;
    case 'or':
      return `(${formulaKey(f.l)}∨${formulaKey(f.r)})`;
    case 'impl':
      return `(${formulaKey(f.l)}→${formulaKey(f.r)})`;
    case 'iff':
      return `(${formulaKey(f.l)}↔${formulaKey(f.r)})`;
    case 'all':
      return `∀${f.v}.${formulaKey(f.f)}`;
    case 'exists':
      return `∃${f.v}.${formulaKey(f.f)}`;
  }
}

export function termVars(t: Term, acc: Set<string>): void {
  if (t.kind === 'var') acc.add(t.name);
  else if (t.kind === 'fn') for (const a of t.args) termVars(a, acc);
}

/** Variables that occur free in `f`, respecting shadowing by inner quantifiers. */
export function freeVars(f: Formula, bound: Set<string> = new Set(), acc: Set<string> = new Set()): Set<string> {
  switch (f.kind) {
    case 'atom':
      for (const a of f.args) {
        const vs = new Set<string>();
        termVars(a, vs);
        for (const v of vs) if (!bound.has(v)) acc.add(v);
      }
      return acc;
    case 'not':
      return freeVars(f.f, bound, acc);
    case 'and':
    case 'or':
    case 'impl':
    case 'iff':
      freeVars(f.l, bound, acc);
      return freeVars(f.r, bound, acc);
    case 'all':
    case 'exists': {
      const inner = new Set(bound);
      inner.add(f.v);
      return freeVars(f.f, inner, acc);
    }
  }
}

export function isClosed(f: Formula): boolean {
  return freeVars(f).size === 0;
}

/** Names of predicates and their arities, plus named individuals. */
export interface Signature {
  preds: Map<string, number>;
  consts: Set<string>;
}

export function collectSignature(forms: Formula[], into?: Signature): Signature {
  const sig: Signature = into ?? { preds: new Map(), consts: new Set() };
  const walkTerm = (t: Term): void => {
    if (t.kind === 'const') sig.consts.add(t.name);
    else if (t.kind === 'fn') {
      sig.consts.add(t.name);
      t.args.forEach(walkTerm);
    }
  };
  const walk = (f: Formula): void => {
    switch (f.kind) {
      case 'atom':
        sig.preds.set(f.pred, f.args.length);
        f.args.forEach(walkTerm);
        return;
      case 'not':
        walk(f.f);
        return;
      case 'and':
      case 'or':
      case 'impl':
      case 'iff':
        walk(f.l);
        walk(f.r);
        return;
      case 'all':
      case 'exists':
        walk(f.f);
        return;
    }
  };
  forms.forEach(walk);
  return sig;
}

export function countNodes(f: Formula): number {
  switch (f.kind) {
    case 'atom':
      return 1 + f.args.reduce((n, a) => n + countTerm(a), 0);
    case 'not':
      return 1 + countNodes(f.f);
    case 'and':
    case 'or':
    case 'impl':
    case 'iff':
      return 1 + countNodes(f.l) + countNodes(f.r);
    case 'all':
    case 'exists':
      return 1 + countNodes(f.f);
  }
}

function countTerm(t: Term): number {
  if (t.kind !== 'fn') return 1;
  return 1 + t.args.reduce((n, a) => n + countTerm(a), 0);
}
