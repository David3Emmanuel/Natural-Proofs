import type { ShapeId, Vocabulary } from '../types';
import type { ArgumentDoc, Claim } from './argument';
import { convertLegacy, type LegacySentence } from './legacy';

export const STORAGE_KEY = 'natural-proofs:v1';

export interface PersistedState {
  version: 6;
  doc: ArgumentDoc;
  vocabulary: Vocabulary;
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
 * Sentences saved before version 6 are shapes; they are converted to the tree.
 * A sentence that cannot be converted keeps its text and formula and becomes a
 * raw claim, so no document loses its argument.
 */
function migrateClaim(stored: StoredClaim): Claim {
  const { surface, ...rest } = stored;
  const claim = rest as Claim;
  if (surface) {
    const converted = convertLegacy(surface as LegacySentence);
    if (converted) return { ...claim, sentence: converted };
    return claim;
  }
  const sentence = claim.sentence as (LegacySentence | undefined) | undefined;
  if (sentence && typeof sentence === 'object' && 'shape' in sentence) {
    const converted = convertLegacy(sentence as LegacySentence);
    if (converted) return { ...claim, sentence: converted };
    const { sentence: _drop, ...raw } = claim;
    return raw;
  }
  return claim;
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
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 6, ...state }));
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
      showFormulas?: unknown;
    };
    if (!parsed.doc) return null;
    if (!parsed.vocabulary || typeof parsed.vocabulary.words !== 'object') return null;
    const doc = normalizeDoc(parsed.doc);
    if (!doc) return null;
    return {
      version: 6,
      doc,
      vocabulary: parsed.vocabulary,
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
