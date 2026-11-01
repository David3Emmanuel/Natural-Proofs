import type { ShapeId, Vocabulary } from '../types';
import type { ArgumentDoc, Claim } from './argument';
import type { Pattern } from '../surface/patterns';
import { SHAPES } from '../logic/shapes';

export const STORAGE_KEY = 'natural-proofs:v1';

export interface PersistedState {
  version: 5;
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
  /** Only present in documents saved before premises and conclusions split. */
  useAsPremise?: boolean;
}

interface StoredDoc {
  title?: unknown;
  definitions?: unknown;
  premises?: unknown;
  conclusions?: unknown;
  claims?: unknown;
  conclusionId?: unknown;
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

/**
 * Bring a document of any saved version up to date. Before version 3 there was
 * one list with a marked conclusion and optional asides; asides are dropped
 * because compounds now hold their parts inside themselves. Definitions became
 * their own list in version 4; older documents simply have none.
 */
export function normalizeDoc(raw: StoredDoc): ArgumentDoc | null {
  const title = typeof raw.title === 'string' ? raw.title : 'An argument';

  if (Array.isArray(raw.definitions) || Array.isArray(raw.premises) || Array.isArray(raw.conclusions)) {
    const definitions = Array.isArray(raw.definitions) ? (raw.definitions as StoredClaim[]) : [];
    const premises = Array.isArray(raw.premises) ? (raw.premises as StoredClaim[]) : [];
    const conclusions = Array.isArray(raw.conclusions) ? (raw.conclusions as StoredClaim[]) : [];
    return {
      title,
      definitions: definitions.map(migrateClaim),
      premises: premises.map(migrateClaim),
      conclusions: conclusions.map(migrateClaim),
    };
  }

  if (Array.isArray(raw.claims)) {
    const stored = raw.claims as StoredClaim[];
    const conclusionId = typeof raw.conclusionId === 'string' ? raw.conclusionId : null;
    return {
      title,
      definitions: [],
      premises: stored
        .filter((claim) => claim.id !== conclusionId && claim.useAsPremise !== false)
        .map(migrateClaim),
      conclusions: stored.filter((claim) => claim.id === conclusionId).map(migrateClaim),
    };
  }

  return null;
}

export function saveState(state: Omit<PersistedState, 'version'>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 5, ...state }));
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
    const parsed = JSON.parse(raw) as {
      doc?: StoredDoc;
      vocabulary?: Vocabulary;
      customPatterns?: unknown;
      showFormulas?: unknown;
    };
    if (!parsed.doc) return null;
    if (!parsed.vocabulary || typeof parsed.vocabulary.words !== 'object') return null;
    const doc = normalizeDoc(parsed.doc);
    if (!doc) return null;
    return {
      version: 5,
      doc,
      vocabulary: parsed.vocabulary,
      customPatterns: Array.isArray(parsed.customPatterns) ? (parsed.customPatterns as Pattern[]) : [],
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
