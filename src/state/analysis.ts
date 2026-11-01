import type { Formula } from '../logic/ast';
import { checkConclusion } from '../logic/entailment';
import type { ConclusionCheck } from '../logic/entailment';
import { describeSentence } from '../logic/describe';
import { allClaims, arityIssues, claimLabel, duplicateGroups, theoryFormulas } from './argument';
import type { Claim } from './argument';
import { phraseBook } from './vocabulary';
import type { WorkspaceState } from './reducer';

export interface ConclusionAnalysis {
  claim: Claim;
  check: ConclusionCheck;
}

export interface Analysis {
  issues: string[];
  /** One entry per conclusion, in document order. Empty while there are issues. */
  conclusions: ConclusionAnalysis[];
  duplicates: string[][];
  readings: Record<string, string>;
  /** Definitions and premises together: everything the checker assumes. */
  theoryFormulas: Formula[];
  /** True when the premises themselves cannot all be true. */
  inconsistent: boolean;
  error?: string;
}

const EMPTY: Analysis = {
  issues: [],
  conclusions: [],
  duplicates: [],
  readings: {},
  theoryFormulas: [],
  inconsistent: false,
};

export function analyze(state: WorkspaceState): Analysis {
  const { doc, vocabulary } = state;
  const book = phraseBook(vocabulary);
  const readings: Record<string, string> = {};
  for (const claim of allClaims(doc)) {
    if (claim.formula) readings[claim.id] = describeSentence(claim.formula, book);
  }

  try {
    const issues: string[] = [];
    if (doc.definitions.length === 0 && doc.premises.length === 0 && doc.conclusions.length === 0) {
      issues.push('Add a premise or a conclusion to get started.');
    } else if (doc.conclusions.length === 0) {
      issues.push('Add a conclusion.');
    }
    doc.definitions.forEach((claim, index) => {
      if (!claim.formula) issues.push(`Definition ${claimLabel('definitions', index)} has no formula yet.`);
    });
    doc.premises.forEach((claim, index) => {
      if (!claim.formula) issues.push(`Premise ${index + 1} has no formula yet.`);
    });
    doc.conclusions.forEach((claim, index) => {
      if (!claim.formula) issues.push(`Conclusion ${claimLabel('conclusions', index)} has no formula yet.`);
    });
    issues.push(...arityIssues(allClaims(doc)));

    const formulas = theoryFormulas(doc);
    if (issues.length > 0) {
      return { ...EMPTY, issues, readings, duplicates: duplicateGroups(doc) };
    }

    const conclusions = doc.conclusions.map((claim) => ({
      claim,
      check: checkConclusion(formulas, claim.formula!),
    }));

    return {
      issues: [],
      conclusions,
      duplicates: duplicateGroups(doc),
      readings,
      theoryFormulas: formulas,
      inconsistent: conclusions.some((entry) => entry.check.status === 'inconsistent'),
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
