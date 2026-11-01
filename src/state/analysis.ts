import type { Formula } from '../logic/ast';
import { collectSignature } from '../logic/ast';
import { checkArgument } from '../logic/entailment';
import type { Verdict } from '../logic/entailment';
import { suggestAssumptions } from '../logic/abduction';
import type { AbductionResult } from '../logic/abduction';
import { describeSentence } from '../logic/describe';
import { arityIssues, conclusion, duplicateGroups, premises } from './argument';
import { phraseBook } from './vocabulary';
import type { WorkspaceState } from './reducer';

export interface Analysis {
  issues: string[];
  verdict: Verdict | null;
  assumptions: AbductionResult | null;
  duplicates: string[][];
  readings: Record<string, string>;
  premiseFormulas: Formula[];
  conclusionFormula: Formula | null;
  error?: string;
}

const EMPTY: Analysis = {
  issues: [],
  verdict: null,
  assumptions: null,
  duplicates: [],
  readings: {},
  premiseFormulas: [],
  conclusionFormula: null,
};

export function analyze(state: WorkspaceState): Analysis {
  const { doc, vocabulary } = state;
  const book = phraseBook(vocabulary);
  const readings: Record<string, string> = {};
  for (const claim of doc.claims) {
    if (claim.formula) readings[claim.id] = describeSentence(claim.formula, book);
  }

  try {
    const issues: string[] = [];
    const conclusionClaim = conclusion(doc);
    if (doc.claims.length === 0) issues.push('Add a sentence to get started.');
    else if (!conclusionClaim) issues.push('Mark which sentence is the conclusion.');
    if (conclusionClaim && !conclusionClaim.formula) {
      issues.push(`The conclusion (“${conclusionClaim.text || 'untitled'}”) has no formula yet.`);
    }
    doc.claims.forEach((claim, index) => {
      if (!claim.formula && claim.id !== doc.conclusionId) {
        issues.push(`Sentence ${index + 1} has no formula yet.`);
      }
    });
    issues.push(...arityIssues(doc.claims));

    const premiseFormulas = premises(doc)
      .map((claim) => claim.formula)
      .filter((formula): formula is Formula => Boolean(formula));
    const conclusionFormula = conclusionClaim?.formula ?? null;

    if (issues.length > 0 || !conclusionFormula) {
      return { ...EMPTY, issues, readings, duplicates: duplicateGroups(doc) };
    }

    const verdict = checkArgument(premiseFormulas, conclusionFormula);
    let assumptions: AbductionResult | null = null;
    if (verdict.status === 'invalid') {
      const signature = collectSignature([...premiseFormulas, conclusionFormula]);
      assumptions = suggestAssumptions(premiseFormulas, conclusionFormula, verdict.models, signature, {
        maxChecks: 120,
      });
    }

    return {
      issues: [],
      verdict,
      assumptions,
      duplicates: duplicateGroups(doc),
      readings,
      premiseFormulas,
      conclusionFormula,
    };
  } catch (error) {
    return {
      ...EMPTY,
      readings,
      duplicates: duplicateGroups(doc),
      error: error instanceof Error ? error.message : String(error),
      issues: ['Something went wrong while checking. The formulas may be larger than the checker can handle.'],
    };
  }
}
