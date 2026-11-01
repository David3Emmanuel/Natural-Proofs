import type { Formula, Term } from './ast';
import { And, All, Exists, Fn, C, EQ, Not, Or, V } from './ast';

export interface Lit {
  neg: boolean;
  pred: string;
  args: Term[];
}

export type Clause = Lit[];

/** Negation normal form: implications and biconditionals removed, negations
 * pushed onto atoms, quantifiers kept. */
export function nnf(f: Formula, negated = false): Formula {
  switch (f.kind) {
    case 'atom':
      return negated ? Not(f) : f;
    case 'not':
      return nnf(f.f, !negated);
    case 'and':
      return negated ? Or(nnf(f.l, true), nnf(f.r, true)) : And(nnf(f.l), nnf(f.r));
    case 'or':
      return negated ? And(nnf(f.l, true), nnf(f.r, true)) : Or(nnf(f.l), nnf(f.r));
    case 'impl':
      return nnf(negated ? And(f.l, Not(f.r)) : Or(Not(f.l), f.r));
    case 'iff':
      return negated
        ? nnf(Or(And(f.l, Not(f.r)), And(Not(f.l), f.r)))
        : nnf(Or(And(f.l, f.r), And(Not(f.l), Not(f.r))));
    case 'all':
      return negated ? Exists(f.v, nnf(f.f, true)) : All(f.v, nnf(f.f));
    case 'exists':
      return negated ? All(f.v, nnf(f.f, true)) : Exists(f.v, nnf(f.f));
  }
}

export function substTerm(t: Term, v: string, replacement: Term): Term {
  if (t.kind === 'var') return t.name === v ? replacement : t;
  if (t.kind === 'fn') return Fn(t.name, t.args.map((a) => substTerm(a, v, replacement)));
  return t;
}

function substFormula(f: Formula, v: string, replacement: Term): Formula {
  switch (f.kind) {
    case 'atom':
      return { kind: 'atom', pred: f.pred, args: f.args.map((a) => substTerm(a, v, replacement)) };
    case 'not':
      return Not(substFormula(f.f, v, replacement));
    case 'and':
      return And(substFormula(f.l, v, replacement), substFormula(f.r, v, replacement));
    case 'or':
      return Or(substFormula(f.l, v, replacement), substFormula(f.r, v, replacement));
    case 'impl':
      return { kind: 'impl', l: substFormula(f.l, v, replacement), r: substFormula(f.r, v, replacement) };
    case 'iff':
      return { kind: 'iff', l: substFormula(f.l, v, replacement), r: substFormula(f.r, v, replacement) };
    case 'all':
    case 'exists':
      if (f.v === v) return f;
      return {
        kind: f.kind,
        v: f.v,
        f: substFormula(f.f, v, replacement),
      };
  }
}

/**
 * Replace existential quantifiers with Skolem functions of the universally
 * quantified variables in scope. The result has only universal quantifiers;
 * semantic unsatisfiability is preserved.
 */
export function skolemize(f: Formula, counter = { n: 0 }, env: string[] = []): Formula {
  switch (f.kind) {
    case 'atom':
      return f;
    case 'not':
      return Not(skolemize(f.f, counter, env));
    case 'and':
      return And(skolemize(f.l, counter, env), skolemize(f.r, counter, env));
    case 'or':
      return Or(skolemize(f.l, counter, env), skolemize(f.r, counter, env));
    case 'impl':
      return { kind: 'impl', l: skolemize(f.l, counter, env), r: skolemize(f.r, counter, env) };
    case 'iff':
      return { kind: 'iff', l: skolemize(f.l, counter, env), r: skolemize(f.r, counter, env) };
    case 'all':
      return All(f.v, skolemize(f.f, counter, [...env, f.v]));
    case 'exists': {
      const name = `sk${counter.n}`;
      counter.n += 1;
      const term: Term = env.length > 0 ? Fn(name, env.map(V)) : C(name);
      return skolemize(substFormula(f.f, f.v, term), counter, env);
    }
  }
}

class TooManyClauses extends Error {}

/** Clause form of a formula that has already been skolemised. */
export function toClauses(f: Formula, cap = 6000): Clause[] {
  const guard = (clauses: Clause[]): Clause[] => {
    if (clauses.length > cap) throw new TooManyClauses();
    return clauses;
  };
  const walk = (g: Formula): Clause[] => {
    switch (g.kind) {
      case 'atom':
        return [[{ neg: false, pred: g.pred, args: g.args }]];
      case 'not':
        if (g.f.kind !== 'atom') throw new Error('clause form requires negation normal form');
        return [[{ neg: true, pred: g.f.pred, args: g.f.args }]];
      case 'and':
        return guard([...walk(g.l), ...walk(g.r)]);
      case 'or': {
        const left = walk(g.l);
        const right = walk(g.r);
        const product: Clause[] = [];
        for (const a of left) {
          for (const b of right) {
            product.push(simplifyClause([...a, ...b]));
            if (product.length > cap) throw new TooManyClauses();
          }
        }
        return product;
      }
      case 'all':
        return walk(g.f);
      case 'exists':
        throw new Error('clause form requires skolemisation first');
      case 'impl':
      case 'iff':
        throw new Error('clause form requires negation normal form');
    }
  };
  return guard(walk(f));
}

export function litKey(l: Lit): string {
  const args = l.args.map(termKeyLocal).join(',');
  return `${l.neg ? '¬' : ''}${l.pred}(${args})`;
}

function termKeyLocal(t: Term): string {
  if (t.kind === 'var') return `?${t.name}`;
  if (t.kind === 'const') return t.name;
  return `${t.name}(${t.args.map(termKeyLocal).join(',')})`;
}

export function clauseKey(c: Clause): string {
  return c
    .map(litKey)
    .sort()
    .join('|');
}

export function simplifyClause(c: Clause): Clause {
  const seen = new Set<string>();
  const out: Clause = [];
  for (const l of c) {
    const key = litKey(l);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(l);
  }
  return out;
}

export function isTautology(c: Clause): boolean {
  const positives = new Set<string>();
  const negatives = new Set<string>();
  for (const l of c) {
    const k = litKey({ ...l, neg: false });
    if (l.neg) negatives.add(k);
    else positives.add(k);
  }
  for (const k of positives) if (negatives.has(k)) return true;
  return false;
}

export function isEqualityLit(l: Lit): boolean {
  return l.pred === EQ;
}

export { TooManyClauses };
