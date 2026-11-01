import type { Formula, Term } from './ast';
import { Fn, V } from './ast';
import type { Clause, Lit } from './clause';
import {
  TooManyClauses,
  clauseKey,
  isTautology,
  nnf,
  simplifyClause,
  skolemize,
  toClauses,
} from './clause';

export interface ProveOutcome {
  refuted: boolean;
  steps: number;
  reason?: 'budget' | 'clauses' | 'incomplete';
}

type Subst = Map<string, Term>;

function walk(t: Term, s: Subst): Term {
  if (t.kind === 'var') {
    const bound = s.get(t.name);
    return bound ? walk(bound, s) : t;
  }
  if (t.kind === 'fn') return Fn(t.name, t.args.map((a) => walk(a, s)));
  return t;
}

function occurs(name: string, t: Term, s: Subst): boolean {
  const walked = walk(t, s);
  if (walked.kind === 'var') return walked.name === name;
  if (walked.kind === 'fn') return walked.args.some((a) => occurs(name, a, s));
  return false;
}

function unify(a: Term, b: Term, s: Subst): Subst | null {
  const x = walk(a, s);
  const y = walk(b, s);
  if (x.kind === 'var' && y.kind === 'var' && x.name === y.name) return s;
  if (x.kind === 'var') {
    if (occurs(x.name, y, s)) return null;
    const next = new Map(s);
    next.set(x.name, y);
    return next;
  }
  if (y.kind === 'var') {
    if (occurs(y.name, x, s)) return null;
    const next = new Map(s);
    next.set(y.name, x);
    return next;
  }
  if (x.kind === 'const' && y.kind === 'const') return x.name === y.name ? s : null;
  if (x.kind === 'fn' && y.kind === 'fn') {
    if (x.name !== y.name || x.args.length !== y.args.length) return null;
    let current: Subst | null = s;
    for (let i = 0; i < x.args.length; i += 1) {
      current = unify(x.args[i], y.args[i], current);
      if (!current) return null;
    }
    return current;
  }
  return null;
}

function unifyArgs(a: Term[], b: Term[], s: Subst): Subst | null {
  if (a.length !== b.length) return null;
  let current: Subst | null = s;
  for (let i = 0; i < a.length; i += 1) {
    current = unify(a[i], b[i], current);
    if (!current) return null;
  }
  return current;
}

function applyLit(l: Lit, s: Subst): Lit {
  return { neg: l.neg, pred: l.pred, args: l.args.map((t) => walk(t, s)) };
}

function termDepth(t: Term): number {
  if (t.kind !== 'fn') return 0;
  return 1 + Math.max(0, ...t.args.map(termDepth));
}

function clauseDepth(c: Clause): number {
  return Math.max(0, ...c.map((l) => Math.max(0, ...l.args.map(termDepth))));
}

function renameClause(clause: Clause, suffix: number): Clause {
  const rename = (t: Term): Term => {
    if (t.kind === 'var') return V(`${t.name}#${suffix}`);
    if (t.kind === 'fn') return Fn(t.name, t.args.map(rename));
    return t;
  };
  return clause.map((l) => ({ ...l, args: l.args.map(rename) }));
}

function subsumes(a: Clause, b: Clause): boolean {
  const attempt = (i: number, s: Subst): boolean => {
    if (i >= a.length) return true;
    for (const candidate of b) {
      if (candidate.neg !== a[i].neg || candidate.pred !== a[i].pred) continue;
      const next = unifyArgs(a[i].args, candidate.args, s);
      if (next && attempt(i + 1, next)) return true;
    }
    return false;
  };
  return attempt(0, new Map());
}

/** Predicate and function symbols in a clause set, with their arities. */
function collectSymbols(clauses: Clause[]): {
  preds: Map<string, number>;
  functions: Map<string, number>;
} {
  const preds = new Map<string, number>();
  const functions = new Map<string, number>();
  const walkTerm = (t: Term): void => {
    if (t.kind === 'fn') {
      functions.set(t.name, t.args.length);
      t.args.forEach(walkTerm);
    }
  };
  for (const c of clauses) {
    for (const l of c) {
      preds.set(l.pred, l.args.length);
      l.args.forEach(walkTerm);
    }
  }
  return { preds, functions };
}

/**
 * Equality by axiomatisation: reflexivity plus substitutivity for every
 * predicate and congruence for every function. Finite, and complete for
 * refutation purposes, at the cost of a larger search space.
 */
function equalityAxioms(
  preds: Map<string, number>,
  functions: Map<string, number>,
  fresh: () => string,
): Clause[] {
  const clauses: Clause[] = [];
  const eq = (a: Term, b: Term): Lit => ({ neg: false, pred: '=', args: [a, b] });
  const neq = (a: Term, b: Term): Lit => ({ neg: true, pred: '=', args: [a, b] });

  const x = V(fresh());
  clauses.push([eq(x, x)]);

  for (const [pred, arity] of preds) {
    for (let position = 0; position < arity; position += 1) {
      const px = V(fresh());
      const py = V(fresh());
      const rest = Array.from({ length: arity }, () => V(fresh()));
      const left = rest.map((t, i) => (i === position ? px : t));
      const right = rest.map((t, i) => (i === position ? py : t));
      clauses.push([
        neq(px, py),
        { neg: true, pred, args: left },
        { neg: false, pred, args: right },
      ]);
    }
  }

  for (const [name, arity] of functions) {
    for (let position = 0; position < arity; position += 1) {
      const px = V(fresh());
      const py = V(fresh());
      const rest = Array.from({ length: arity }, () => V(fresh()));
      const left = rest.map((t, i) => (i === position ? px : t));
      const right = rest.map((t, i) => (i === position ? py : t));
      clauses.push([neq(px, py), eq(Fn(name, left), Fn(name, right))]);
    }
  }
  return clauses;
}

function clausify(forms: Formula[]): { clauses: Clause[]; incomplete: boolean } {
  const skolemCounter = { n: 0 };
  const raw: Clause[] = [];
  for (const form of forms) {
    const normalized = nnf(form);
    const skolemised = skolemize(normalized, skolemCounter);
    raw.push(...toClauses(skolemised));
  }
  const clauses = raw
    .map((c, index) => simplifyClause(renameClause(c, index)))
    .filter((c) => !isTautology(c));

  const hasEquality = clauses.some((c) => c.some((l) => l.pred === '='));
  if (hasEquality) {
    let counter = clauses.length;
    const fresh = (): string => `e${counter++}`;
    const { preds, functions } = collectSymbols(clauses);
    const axioms = equalityAxioms(preds, functions, fresh).map((c, i) =>
      simplifyClause(renameClause(c, clauses.length + i)),
    );
    clauses.push(...axioms.filter((c) => !isTautology(c)));
  }
  return { clauses, incomplete: false };
}

/**
 * Refute a set of formulas: a returned `refuted: true` is a closed derivation,
 * which is evidence that the set is unsatisfiable. Anything else means only
 * that this search did not finish within its budget.
 */
export function refute(forms: Formula[], budget = 20_000): ProveOutcome {
  let clauses: Clause[];
  try {
    clauses = clausify(forms).clauses;
  } catch (error) {
    if (error instanceof TooManyClauses) return { refuted: false, steps: 0, reason: 'clauses' };
    return { refuted: false, steps: 0, reason: 'incomplete' };
  }

  const passive: Clause[] = [];
  const active: Clause[] = [];
  const known = new Set<string>();
  let steps = 0;

  const add = (clause: Clause): boolean => {
    const simplified = simplifyClause(clause);
    if (isTautology(simplified)) return false;
    if (simplified.length === 0) return true;
    const key = clauseKey(simplified);
    if (known.has(key)) return false;
    for (const existing of active) if (subsumes(existing, simplified)) return false;
    for (const existing of passive) if (subsumes(existing, simplified)) return false;
    known.add(key);
    passive.push(simplified);
    return false;
  };

  for (const clause of clauses) {
    if (add(clause)) return { refuted: true, steps };
  }

  while (passive.length > 0) {
    if (steps > budget) return { refuted: false, steps, reason: 'budget' };

    let bestIndex = 0;
    for (let i = 1; i < passive.length; i += 1) {
      if (passive[i].length < passive[bestIndex].length) bestIndex = i;
    }
    const given = passive.splice(bestIndex, 1)[0];
    const others = [...active, ...passive];

    // Factorisation: merge two literals that can be made identical.
    for (let i = 0; i < given.length; i += 1) {
      for (let j = i + 1; j < given.length; j += 1) {
        if (given[i].neg !== given[j].neg || given[i].pred !== given[j].pred) continue;
        const subst = unifyArgs(given[i].args, given[j].args, new Map());
        if (!subst) continue;
        steps += 1;
        const factored = simplifyClause(given.map((l) => applyLit(l, subst)));
        if (factored.length < given.length && clauseDepth(factored) <= 8) {
          if (add(factored)) return { refuted: true, steps };
        }
      }
    }

    for (const other of others) {
      for (const a of given) {
        for (const b of other) {
          if (a.neg === b.neg || a.pred !== b.pred || a.args.length !== b.args.length) continue;
          const subst = unifyArgs(a.args, b.args, new Map());
          if (!subst) continue;
          steps += 1;
          if (steps > budget) return { refuted: false, steps, reason: 'budget' };
          const rest: Lit[] = [];
          for (const l of given) if (l !== a) rest.push(applyLit(l, subst));
          for (const l of other) if (l !== b) rest.push(applyLit(l, subst));
          if (rest.length === 0) return { refuted: true, steps };
          const resolvent = simplifyClause(rest);
          if (isTautology(resolvent)) continue;
          if (clauseDepth(resolvent) > 8) continue;
          if (add(resolvent)) return { refuted: true, steps };
        }
      }
    }
    active.push(given);
  }

  return { refuted: false, steps };
}
