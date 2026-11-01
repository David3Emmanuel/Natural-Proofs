import type { Formula, Signature } from './ast';
import { Not, collectSignature } from './ast';
import type { Model } from './model';
import { refute } from './prove';
import { findCountermodels, findSituation } from './search';

export interface CheckOptions {
  maxObjects?: number;
  proveBudget?: number;
  maxModels?: number;
}

export type Verdict =
  | { status: 'valid' }
  | { status: 'invalid'; models: Model[]; sizesTried: number[] }
  | { status: 'inconsistent'; models: Model[] }
  | { status: 'unknown'; reason: 'budget' | 'no-countermodel'; maxObjects: number };

export const DEFAULT_MAX_OBJECTS = 4;
export const DEFAULT_PROVE_BUDGET = 20_000;

export function hasQuantifier(f: Formula): boolean {
  switch (f.kind) {
    case 'all':
    case 'exists':
      return true;
    case 'not':
      return hasQuantifier(f.f);
    case 'and':
    case 'or':
    case 'impl':
    case 'iff':
      return hasQuantifier(f.l) || hasQuantifier(f.r);
    default:
      return false;
  }
}

export function signatureOf(forms: Formula[]): Signature {
  return collectSignature(forms);
}

/**
 * Decide whether the conclusion follows from the premises.
 *
 * A verdict of `valid` always comes from a closed refutation, and a verdict of
 * `invalid` always carries a model that the caller can re-check. Everything
 * else is reported as undetermined, together with the limit that stopped it.
 */
export function checkArgument(
  premises: Formula[],
  conclusion: Formula,
  opts: CheckOptions = {},
): Verdict {
  const all = [...premises, conclusion];
  const quantifierFree = !all.some(hasQuantifier);
  const sig = collectSignature(all);
  const exactSize = Math.max(1, sig.consts.size);
  const maxObjects = quantifierFree ? exactSize : (opts.maxObjects ?? DEFAULT_MAX_OBJECTS);
  const proveBudget = opts.proveBudget ?? DEFAULT_PROVE_BUDGET;
  const maxModels = opts.maxModels ?? 6;

  if (quantifierFree) {
    const premiseSearch = findSituation(premises, { maxObjects, maxModels: 1 });
    if (premiseSearch.models.length === 0) {
      if (premiseSearch.exhausted) return { status: 'inconsistent', models: [] };
      return { status: 'unknown', reason: 'budget', maxObjects };
    }
    const counterSearch = findCountermodels(premises, conclusion, { maxObjects, maxModels });
    if (counterSearch.models.length > 0) {
      return { status: 'invalid', models: counterSearch.models, sizesTried: counterSearch.sizesTried };
    }
    if (counterSearch.exhausted) return { status: 'valid' };
    return { status: 'unknown', reason: 'no-countermodel', maxObjects };
  }

  const counterSearch = findCountermodels(premises, conclusion, { maxObjects, maxModels });
  if (counterSearch.models.length > 0) {
    return { status: 'invalid', models: counterSearch.models, sizesTried: counterSearch.sizesTried };
  }

  // No counterexample in any situation up to the bound. Before trusting a
  // proof, make sure the premises can be true at all: otherwise the argument
  // is vacuous and saying "it follows" would mislead.
  const premiseSearch = findSituation(premises, { maxObjects, maxModels: 1 });
  if (premiseSearch.models.length === 0 && premiseSearch.exhausted) {
    const inconsistency = refute(premises, proveBudget);
    if (inconsistency.refuted) return { status: 'inconsistent', models: [] };
  }

  const attempt = refute([...premises, Not(conclusion)], proveBudget);
  if (attempt.refuted) return { status: 'valid' };

  return {
    status: 'unknown',
    reason: attempt.reason === 'budget' ? 'budget' : 'no-countermodel',
    maxObjects,
  };
}

export type VerdictStatus = Verdict['status'];

export type ConclusionStatus =
  | 'must-be-true'
  | 'must-be-false'
  | 'undetermined'
  | 'unknown'
  | 'inconsistent';

export interface ConclusionCheck {
  status: ConclusionStatus;
  /** Premises entail the conclusion. */
  positive: Verdict;
  /** Premises entail the negation of the conclusion, when it was checked. */
  negative: Verdict | null;
}

/**
 * Answer a question about a conclusion in three ways rather than one.
 *
 * `must-be-false` is a definite answer, and is decided by refuting the
 * negation: the conclusion is false in every situation the premises allow.
 * Leaving it as "does not follow" would make the reader write the negation
 * themselves.
 */
export function checkConclusion(
  premises: Formula[],
  conclusion: Formula,
  opts: CheckOptions = {},
): ConclusionCheck {
  const positive = checkArgument(premises, conclusion, opts);
  if (positive.status === 'valid') return { status: 'must-be-true', positive, negative: null };
  if (positive.status === 'inconsistent') return { status: 'inconsistent', positive, negative: null };

  const negative = checkArgument(premises, Not(conclusion), opts);
  if (negative.status === 'valid') return { status: 'must-be-false', positive, negative };
  if (negative.status === 'inconsistent') return { status: 'inconsistent', positive, negative };
  if (positive.status === 'invalid' && negative.status === 'invalid') {
    return { status: 'undetermined', positive, negative };
  }
  return { status: 'unknown', positive, negative };
}
