import type { Sentence, Vocabulary } from '../types';
import type { Formula } from '../logic/ast';
import { C, formulaKey } from '../logic/ast';
import { buildFormula } from '../logic/shapes';
import { SHAPES } from '../logic/shapes';
import { RealizeError, realizeSentence } from '../surface/realize';

export interface Claim {
  id: string;
  text: string;
  formula: Formula | null;
  /** The formula as typed, when the claim was composed by hand. */
  raw?: string;
  source: 'built' | 'raw';
  /** The composed sentence, when the claim came from the composer. */
  sentence?: Sentence;
  issue?: string;
}

/** Premises and conclusions are separate lists: a sentence is one or the other. */
export type ClaimListId = 'premises' | 'conclusions';

export interface ArgumentDoc {
  title: string;
  premises: Claim[];
  conclusions: Claim[];
}

let idCounter = 0;

export function newId(prefix = 'c'): string {
  idCounter += 1;
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${random}-${idCounter}`;
}

export function emptyDocument(): ArgumentDoc {
  return { title: 'An argument', premises: [], conclusions: [] };
}

export function newClaim(parts: Partial<Claim> = {}): Claim {
  return {
    id: newId(),
    text: '',
    formula: null,
    source: 'raw',
    ...parts,
  };
}

export function claimsOf(doc: ArgumentDoc, list: ClaimListId): Claim[] {
  return list === 'premises' ? doc.premises : doc.conclusions;
}

export function allClaims(doc: ArgumentDoc): Claim[] {
  return [...doc.premises, ...doc.conclusions];
}

export function withList(doc: ArgumentDoc, list: ClaimListId, claims: Claim[]): ArgumentDoc {
  return list === 'premises' ? { ...doc, premises: claims } : { ...doc, conclusions: claims };
}

export function premiseFormulas(doc: ArgumentDoc): Formula[] {
  return doc.premises
    .map((claim) => claim.formula)
    .filter((formula): formula is Formula => Boolean(formula));
}

/** How a claim is labelled in the interface: 1..n for premises, C1..Cn for conclusions. */
export function claimLabel(list: ClaimListId, index: number): string {
  return list === 'premises' ? `${index + 1}` : `C${index + 1}`;
}

/** Turn a sentence tree into a formula and the sentence it realizes. */
export function materialize(
  sentence: Sentence,
  vocabulary: Vocabulary,
): { formula: Formula; text: string } | { error: string } {
  const spec = SHAPES[sentence.shape];
  if (!spec) return { error: "I don't know that kind of sentence." };

  const constants: Record<string, import('../logic/ast').Term> = {};
  const words: Record<string, { symbol: string }> = {};
  const formulas: Record<string, Formula> = {};

  for (const role of spec.roles) {
    const value = sentence.fills[role.id];
    if (value === undefined) return { error: `Choose ${role.prompt}.` };
    if (typeof value === 'string') {
      if (role.kind === 'word' || role.kind === 'word2') {
        words[role.id] = { symbol: value };
      } else if (role.kind === 'constant') {
        constants[role.id] = C(value);
      } else {
        return { error: `The ${role.prompt} is missing.` };
      }
      continue;
    }
    if (role.kind !== 'claim') return { error: `The ${role.prompt} cannot be a sentence.` };
    const inner = materialize(value, vocabulary);
    if ('error' in inner) return inner;
    formulas[role.id] = inner.formula;
  }

  let formula = buildFormula(sentence.shape, { words, constants, formulas });
  if (sentence.negated) formula = { kind: 'not', f: formula };

  try {
    return { formula, text: realizeSentence(sentence, vocabulary) };
  } catch (error) {
    if (error instanceof RealizeError) return { error: error.message };
    throw error;
  }
}

/** Claim ids whose formulas say the same thing, across both lists. */
export function duplicateGroups(doc: ArgumentDoc): string[][] {
  const byKey = new Map<string, string[]>();
  for (const claim of allClaims(doc)) {
    if (!claim.formula) continue;
    const key = formulaKey(claim.formula);
    const group = byKey.get(key) ?? [];
    group.push(claim.id);
    byKey.set(key, group);
  }
  return [...byKey.values()].filter((group) => group.length > 1);
}

/** Predicates used with more than one number of arguments. */
export function arityIssues(claims: Claim[]): string[] {
  const arities = new Map<string, number>();
  const bad = new Set<string>();
  const visit = (f: Formula): void => {
    switch (f.kind) {
      case 'atom': {
        const existing = arities.get(f.pred);
        if (existing !== undefined && existing !== f.args.length) bad.add(f.pred);
        if (existing === undefined) arities.set(f.pred, f.args.length);
        return;
      }
      case 'not':
        visit(f.f);
        return;
      case 'and':
      case 'or':
      case 'impl':
      case 'iff':
        visit(f.l);
        visit(f.r);
        return;
      case 'all':
      case 'exists':
        visit(f.f);
        return;
    }
  };
  for (const claim of claims) if (claim.formula) visit(claim.formula);
  return [...bad].map((pred) => `“${pred}” is used with different numbers of arguments.`);
}
