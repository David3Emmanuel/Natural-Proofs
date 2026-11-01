import type { ShapeId, Vocabulary } from '../types';
import type { Formula } from '../logic/ast';
import { EQ } from '../logic/ast';
import type { Pattern } from '../surface/patterns';
import { SEED_PATTERNS } from '../surface/patterns';

export interface MatchedSurface {
  shape: ShapeId;
  pattern: Pattern;
  fills: Record<string, string>;
}

function unaryOf(f: Formula, variable: string): string | null {
  if (f.kind !== 'atom' || f.args.length !== 1) return null;
  const arg = f.args[0];
  if (arg.kind !== 'var' || arg.name !== variable) return null;
  return f.pred;
}

function seed(id: string): Pattern {
  const found = SEED_PATTERNS.find((p) => p.id === id);
  if (!found) throw new Error(`missing seed pattern ${id}`);
  return found;
}

const NEGATIVE_PATTERN: Partial<Record<ShapeId, string>> = {
  predication: 'p.not',
  identity: 'i.not',
  relation: 'r.not',
};

/**
 * Try to express a formula in one of the seeded wordings. Used when a formula
 * arrives from somewhere other than the composer (a suggestion, or a hand-typed
 * formula) and a natural sentence is wanted rather than a bare symbol string.
 */
export function matchSurface(formula: Formula, vocabulary: Vocabulary): MatchedSurface | null {
  const hasWord = (symbol: string) => Boolean(vocabulary.words[symbol]);
  const hasThing = (symbol: string) => Boolean(vocabulary.constants[symbol]);

  if (formula.kind === 'atom') {
    if (formula.pred === EQ) {
      const [a, b] = formula.args;
      if (a.kind !== 'const' || b.kind !== 'const' || !hasThing(a.name) || !hasThing(b.name)) return null;
      return { shape: 'identity', pattern: seed('i.is'), fills: { C: a.name, D: b.name } };
    }
    if (!hasWord(formula.pred)) return null;
    if (formula.args.length === 1) {
      const term = formula.args[0];
      if (term.kind !== 'const' || !hasThing(term.name)) return null;
      return { shape: 'predication', pattern: seed('p.one'), fills: { C: term.name, A: formula.pred } };
    }
    if (formula.args.length === 2) {
      const [a, b] = formula.args;
      if (a.kind !== 'const' || b.kind !== 'const') return null;
      if (!hasThing(a.name) || !hasThing(b.name)) return null;
      return { shape: 'relation', pattern: seed('r.active'), fills: { C: a.name, R: formula.pred, D: b.name } };
    }
    return null;
  }

  if (formula.kind === 'not') {
    const positive = matchSurface(formula.f, vocabulary);
    if (!positive) return null;
    const negativeId = NEGATIVE_PATTERN[positive.shape];
    if (!negativeId) return null;
    return { ...positive, pattern: seed(negativeId) };
  }

  if (formula.kind === 'all' && formula.f.kind === 'impl') {
    const left = unaryOf(formula.f.l, formula.v);
    if (!left || !hasWord(left)) return null;
    const right = formula.f.r;
    if (right.kind === 'atom') {
      const other = unaryOf(right, formula.v);
      if (!other || !hasWord(other)) return null;
      return { shape: 'universal', pattern: seed('u.every'), fills: { A: left, B: other } };
    }
    if (right.kind === 'not' && right.f.kind === 'atom') {
      const other = unaryOf(right.f, formula.v);
      if (!other || !hasWord(other)) return null;
      return { shape: 'universalNegative', pattern: seed('un.no'), fills: { A: left, B: other } };
    }
    return null;
  }

  if (formula.kind === 'exists' && formula.f.kind === 'and') {
    const left = unaryOf(formula.f.l, formula.v);
    if (!left || !hasWord(left)) return null;
    const right = formula.f.r;
    if (right.kind === 'atom') {
      const other = unaryOf(right, formula.v);
      if (!other || !hasWord(other)) return null;
      return { shape: 'existential', pattern: seed('ex.some'), fills: { A: left, B: other } };
    }
    if (right.kind === 'not' && right.f.kind === 'atom') {
      const other = unaryOf(right.f, formula.v);
      if (!other || !hasWord(other)) return null;
      return { shape: 'existentialNegative', pattern: seed('en.some'), fills: { A: left, B: other } };
    }
  }

  return null;
}
