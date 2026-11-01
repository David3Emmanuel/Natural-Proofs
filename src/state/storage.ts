import type { ShapeId, Vocabulary } from '../types';
import type { ArgumentDoc, Claim } from './argument';
import type { Pattern } from '../surface/patterns';
import { SHAPES } from '../logic/shapes';

export const STORAGE_KEY = 'natural-proofs:v1';

export interface PersistedState {
  version: 2;
  doc: ArgumentDoc;
  vocabulary: Vocabulary;
  customPatterns: Pattern[];
  showFormulas: boolean;
}

interface StoredSurface {
  shape: ShapeId;
  patternId: string;
  template: string;
  negated?: boolean;
  fills: Record<string, string>;
}

interface StoredClaim extends Partial<Claim> {
  surface?: StoredSurface;
}

/**
 * Documents saved before sentences became trees stored their wording on a flat
 * `surface`, with compound parts referring to other claims by id. A claim that
 * refers to another claim cannot be nested without those claims, so its wording
 * is dropped and the formula and text are kept.
 */
function migrateClaim(stored: StoredClaim): Claim {
  const { surface, ...rest } = stored;
  const claim = rest as Claim;
  if (!surface) return claim;
  const shape = SHAPES[surface.shape];
  if (!shape) return claim;
  const claimRoles = shape.roles.filter((role) => role.kind === 'claim').map((role) => role.id);
  if (claimRoles.some((role) => typeof surface.fills?.[role] === 'string')) return claim;
  return {
    ...claim,
    sentence: {
      shape: surface.shape,
      patternId: surface.patternId,
      template: surface.template,
      negated: surface.negated,
      fills: surface.fills,
    },
  };
}

export function saveState(state: Omit<PersistedState, 'version'>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, ...state }));
  } catch {
    // Storage can be full or blocked; losing the autosave is not worth an error.
  }
}

export function loadState(): PersistedState | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedState> & { doc?: { claims?: unknown } };
    if (!parsed.doc || !Array.isArray(parsed.doc.claims)) return null;
    if (!parsed.vocabulary || typeof parsed.vocabulary.words !== 'object') return null;

    const claims = (parsed.doc.claims as StoredClaim[]).map(migrateClaim);
    return {
      version: 2,
      doc: { ...parsed.doc, claims } as ArgumentDoc,
      vocabulary: parsed.vocabulary,
      customPatterns: Array.isArray(parsed.customPatterns) ? parsed.customPatterns : [],
      showFormulas: Boolean(parsed.showFormulas),
    };
  } catch {
    return null;
  }
}

export function clearState(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
