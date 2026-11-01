import type { Formula, Signature } from './ast';
import {
  All,
  And,
  Atom,
  C,
  EQ,
  Exists,
  Impl,
  Not,
  V,
  collectSignature,
  countNodes,
  formulaKey,
  substitute,
} from './ast';
import type { Model } from './model';
import { evaluate } from './eval';
import { checkArgument } from './entailment';
import type { CheckOptions } from './entailment';
import { findSituation } from './search';

export type SuggestionKind = 'universal' | 'existential' | 'ground';

export interface Suggestion {
  formula: Formula;
  kind: SuggestionKind;
  /** How many of the shown countermodels this premise rules out. */
  blocks: number;
  score: number;
}

export interface AbductionOptions extends CheckOptions {
  maxCandidates?: number;
  maxChecks?: number;
  maxPairs?: number;
}

/** A valid repair that closes the argument only by emptying a kind. */
export interface HollowRepair {
  /** One candidate premise, or two when it is a pair. */
  formulas: Formula[];
  /** The conclusion predicate this repair would leave with no instances. */
  empties: string;
}

export interface AbductionResult {
  singles: Suggestion[];
  pairs: Suggestion[][];
  /** Candidate premises that would make the premises inconsistent. */
  contradictions: Formula[];
  /** Repairs shown apart because the conclusion is true of nothing under them. */
  hollow: HollowRepair[];
  exhausted: boolean;
  checked: number;
}

const X = V('x');

/** Candidate suppressed premises, drawn only from the argument's own words. */
export function generateCandidates(signature: Signature, maxCandidates = 400): Formula[] {
  const unary = [...signature.preds.entries()]
    .filter(([pred, arity]) => pred !== EQ && arity === 1)
    .map(([pred]) => pred);
  const consts = [...signature.consts].sort();
  const out: Formula[] = [];
  const seen = new Set<string>();
  const push = (f: Formula): void => {
    if (out.length >= maxCandidates) return;
    const key = formulaKey(f);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(f);
  };

  for (const pred of unary) {
    // Candidates must be closed sentences. A bare "everything is P" or
    // "nothing is P" is closed, but it is almost never the premise an argument
    // leaves unsaid, and it makes hollow suggestions ("Everything is Greek").
    // Only the existential is offered here; restricted claims come from the
    // implication families below.
    push(Exists('x', Atom(pred, [X])));
    for (const other of unary) {
      if (other === pred) continue;
      push(All('x', Impl(Atom(pred, [X]), Atom(other, [X]))));
      push(All('x', Impl(Atom(pred, [X]), Not(Atom(other, [X])))));
      push(Exists('x', And(Atom(pred, [X]), Atom(other, [X]))));
    }
  }

  for (const pred of unary) {
    for (const name of consts) {
      push(Atom(pred, [{ kind: 'const', name }]));
      push(Not(Atom(pred, [{ kind: 'const', name }])));
    }
  }

  for (const name of consts) {
    for (const left of unary) {
      for (const right of unary) {
        if (left === right) continue;
        push(
          Impl(Atom(left, [{ kind: 'const', name }]), Atom(right, [{ kind: 'const', name }])),
        );
        push(
          Impl(
            Atom(left, [{ kind: 'const', name }]),
            Not(Atom(right, [{ kind: 'const', name }])),
          ),
        );
      }
    }
  }

  // Two conditions together implying a third: the shape of "anything that takes
  // years to learn and can be automated is not worth the effort". Added last
  // because it is the largest family, so the simpler candidates are always kept.
  for (const first of unary) {
    for (const second of unary) {
      if (first === second) continue;
      for (const result of unary) {
        if (result === first || result === second) continue;
        const pair = And(Atom(first, [X]), Atom(second, [X]));
        push(All('x', Impl(pair, Atom(result, [X]))));
        push(All('x', Impl(pair, Not(Atom(result, [X])))));
      }
    }
  }

  return out;
}

function kindOf(f: Formula): SuggestionKind {
  if (f.kind === 'all' || f.kind === 'exists') return f.kind === 'all' ? 'universal' : 'existential';
  return 'ground';
}

/**
 * A general statement is what an argument usually takes for granted; a premise
 * that only names the individuals in front of us is a technicality, and should
 * not be offered first.
 */
function kindBonus(kind: SuggestionKind): number {
  if (kind === 'universal') return 4;
  if (kind === 'existential') return 2;
  return 0;
}

/** Unary predicates named by the conclusion: the kinds a repair can empty. */
function conclusionKinds(conclusion: Formula): string[] {
  const signature = collectSignature([conclusion]);
  return [...signature.preds.entries()]
    .filter(([pred, arity]) => pred !== EQ && arity === 1)
    .map(([pred]) => pred);
}

/** False when the premises already leave no room for the kind. */
function kindIsOpen(premises: Formula[], pred: string, opts: AbductionOptions): boolean {
  const search = findSituation([...premises, Exists('z', Atom(pred, [V('z')]))], {
    maxObjects: opts.maxObjects,
  });
  return search.models.length > 0;
}

/**
 * The kind this repair would empty, or null when the repair is real.
 *
 * "Every monarchy is a republic" makes the tax conclusion true only because it
 * leaves no monarchies: the conclusion is then true of nothing. Such a premise
 * is a valid repair, but not an assumption the argument was making.
 */
function emptiedKind(
  premises: Formula[],
  repair: Formula[],
  conclusion: Formula,
  kinds: string[],
  opts: AbductionOptions,
  budget: { left: number },
): string | null {
  for (const pred of kinds) {
    if (budget.left <= 0) return null;
    budget.left -= 1;
    const exists = Exists('z', Atom(pred, [V('z')]));
    const verdict = checkArgument([...premises, ...repair, exists], conclusion, opts);
    if (verdict.status === 'inconsistent' || verdict.status === 'invalid') return pred;
  }
  return null;
}

function flattenAnd(f: Formula): Formula[] {
  return f.kind === 'and' ? [...flattenAnd(f.l), ...flattenAnd(f.r)] : [f];
}

/**
 * The criteria of a defined term are the premises its use is missing.
 *
 * A definition `∀x(P(x) ↔ φ(x))` licenses replacing P(c) with φ(c); when the
 * conclusion is about c, φ(c) is the natural suppressed premise. Criteria the
 * premises already give are dropped, so the suggestion is what is actually
 * missing rather than a conjunction repeating a premise.
 */
function definitionExpansions(
  premises: Formula[],
  consts: string[],
  opts: CheckOptions,
): Formula[] {
  const out: Formula[] = [];
  for (const premise of premises) {
    if (premise.kind !== 'all' || premise.f.kind !== 'iff') continue;
    for (const name of consts) {
      const term = C(name);
      for (const side of [premise.f.l, premise.f.r]) {
        const instance = substitute(side, premise.v, term);
        const parts = flattenAnd(instance).filter(
          (part) => checkArgument(premises, part, opts).status !== 'valid',
        );
        if (parts.length === 0) continue;
        out.push(parts.reduce((left, right) => And(left, right)));
      }
    }
  }
  return out;
}

/**
 * Suggest premises that would close the argument. Every suggestion is tested by
 * a full validity check of premises + suggestion; the countermodels are used
 * only to order the list and to explain why a suggestion matters.
 */
export function suggestAssumptions(
  premises: Formula[],
  conclusion: Formula,
  models: Model[],
  signature: Signature,
  opts: AbductionOptions = {},
): AbductionResult {
  const maxCandidates = opts.maxCandidates ?? 400;
  const maxChecks = opts.maxChecks ?? 250;
  const maxPairs = opts.maxPairs ?? 6;

  if (models.length === 0) {
    return { singles: [], pairs: [], contradictions: [], hollow: [], exhausted: false, checked: 0 };
  }

  const conclusionKey = formulaKey(conclusion);
  const conclusionPreds = new Set<string>();
  collectPreds(conclusion, conclusionPreds);

  const candidates = generateCandidates(signature, maxCandidates);
  // Definitions contribute criteria the vocabulary alone would not rank.
  const expanded = definitionExpansions(premises, [...signature.consts], opts);
  if (expanded.length > 0) {
    const seen = new Set(candidates.map((candidate) => formulaKey(candidate)));
    for (const candidate of expanded) {
      const key = formulaKey(candidate);
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push(candidate);
    }
  }
  const scored: Array<{ formula: Formula; blocks: number; size: number; relevant: boolean }> = [];
  for (const candidate of candidates) {
    let blocks = 0;
    for (const model of models) {
      if (!evaluate(candidate, model)) blocks += 1;
    }
    if (blocks === 0) continue;
    const preds = new Set<string>();
    collectPreds(candidate, preds);
    const relevant = [...preds].some((p) => conclusionPreds.has(p));
    scored.push({ formula: candidate, blocks, size: countNodes(candidate), relevant });
  }

  scored.sort((a, b) => {
    if (b.blocks !== a.blocks) return b.blocks - a.blocks;
    if (a.size !== b.size) return a.size - b.size;
    return Number(b.relevant) - Number(a.relevant);
  });

  const singles: Suggestion[] = [];
  const contradictions: Formula[] = [];
  const nearMisses: Suggestion[] = [];
  const hollow: HollowRepair[] = [];
  let checked = 0;
  let exhausted = false;

  // The kinds are surveyed lazily: a call with no valid repair never pays for it.
  let openKinds: string[] | null = null;
  const kinds = (): string[] => {
    if (!openKinds) {
      openKinds = conclusionKinds(conclusion).filter((pred) => kindIsOpen(premises, pred, opts));
    }
    return openKinds;
  };
  const budget = { left: 40 };

  for (const candidate of scored) {
    if (checked >= maxChecks) {
      exhausted = true;
      break;
    }
    checked += 1;
    const verdict = checkArgument([...premises, candidate.formula], conclusion, opts);
    if (verdict.status === 'valid') {
      if (formulaKey(candidate.formula) === conclusionKey) continue;
      const empties = emptiedKind(premises, [candidate.formula], conclusion, kinds(), opts, budget);
      if (empties) {
        hollow.push({ formulas: [candidate.formula], empties });
        continue;
      }
      const kind = kindOf(candidate.formula);
      singles.push({
        formula: candidate.formula,
        kind,
        blocks: candidate.blocks,
        score:
          candidate.blocks * 10 -
          candidate.size +
          (candidate.relevant ? 3 : 0) +
          kindBonus(kind),
      });
    } else if (verdict.status === 'inconsistent') {
      contradictions.push(candidate.formula);
    } else if (verdict.status === 'invalid') {
      const kind = kindOf(candidate.formula);
      nearMisses.push({
        formula: candidate.formula,
        kind,
        blocks: candidate.blocks,
        score: candidate.blocks * 10 - candidate.size + kindBonus(kind),
      });
    }
  }

  singles.sort((a, b) => b.score - a.score);
  const pairs: Suggestion[][] = [];
  if (singles.length === 0 && nearMisses.length > 0) {
    const shortlist = nearMisses.slice(0, maxPairs);
    outer: for (let i = 0; i < shortlist.length; i += 1) {
      for (let j = i + 1; j < shortlist.length; j += 1) {
        if (checked >= maxChecks) {
          exhausted = true;
          break outer;
        }
        checked += 1;
        const verdict = checkArgument(
          [...premises, shortlist[i].formula, shortlist[j].formula],
          conclusion,
          opts,
        );
        if (verdict.status === 'valid') {
          const pair = [shortlist[i].formula, shortlist[j].formula];
          const empties = emptiedKind(premises, pair, conclusion, kinds(), opts, budget);
          if (empties) hollow.push({ formulas: pair, empties });
          else pairs.push([shortlist[i], shortlist[j]]);
        }
      }
    }
  }

  // A premise about one named individual is a special case of a general one.
  // When both close the argument, show the general statement rather than the
  // special case, and keep the ground one only when it is the only option.
  const shown = singles.some((suggestion) => suggestion.kind === 'universal')
    ? singles.filter((suggestion) => suggestion.kind !== 'ground')
    : singles;

  return {
    singles: shown.slice(0, 6),
    pairs: pairs.slice(0, 3),
    contradictions: contradictions.slice(0, 4),
    hollow: hollow.slice(0, 6),
    exhausted,
    checked,
  };
}

function collectPreds(f: Formula, acc: Set<string>): void {
  switch (f.kind) {
    case 'atom':
      if (f.pred !== EQ) acc.add(f.pred);
      return;
    case 'not':
      collectPreds(f.f, acc);
      return;
    case 'and':
    case 'or':
    case 'impl':
    case 'iff':
      collectPreds(f.l, acc);
      collectPreds(f.r, acc);
      return;
    case 'all':
    case 'exists':
      collectPreds(f.f, acc);
      return;
  }
}
