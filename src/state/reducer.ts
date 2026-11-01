import type { NamedThing, Vocabulary, Word } from '../types';
import type { ArgumentDoc, Claim } from './argument';
import type { Pattern } from '../surface/patterns';
import { EXAMPLES } from './examples';
import { loadState } from './storage';

export interface WorkspaceState {
  doc: ArgumentDoc;
  vocabulary: Vocabulary;
  customPatterns: Pattern[];
  showFormulas: boolean;
}

export type Action =
  | { type: 'load-example'; id: string }
  | { type: 'load-state'; state: WorkspaceState }
  | { type: 'title'; title: string }
  | { type: 'add-claim'; claim: Claim }
  | { type: 'add-claims'; claims: Claim[] }
  | { type: 'update-claim'; id: string; patch: Partial<Claim> }
  | { type: 'remove-claim'; id: string }
  | { type: 'set-conclusion'; id: string }
  | { type: 'move-claim'; id: string; direction: -1 | 1 }
  | { type: 'upsert-word'; word: Word }
  | { type: 'remove-word'; symbol: string }
  | { type: 'upsert-thing'; thing: NamedThing }
  | { type: 'remove-thing'; symbol: string }
  | { type: 'add-pattern'; pattern: Pattern }
  | { type: 'remove-pattern'; id: string }
  | { type: 'toggle-formulas' };

export function initialState(): WorkspaceState {
  const stored = loadState();
  if (stored) {
    return {
      doc: stored.doc,
      vocabulary: stored.vocabulary,
      customPatterns: stored.customPatterns,
      showFormulas: stored.showFormulas,
    };
  }
  const example = EXAMPLES[0].build();
  return { doc: example.doc, vocabulary: example.vocabulary, customPatterns: [], showFormulas: true };
}

function replaceClaim(doc: ArgumentDoc, id: string, patch: Partial<Claim>): ArgumentDoc {
  return { ...doc, claims: doc.claims.map((claim) => (claim.id === id ? { ...claim, ...patch } : claim)) };
}

export function reducer(state: WorkspaceState, action: Action): WorkspaceState {
  switch (action.type) {
    case 'load-example': {
      const example = EXAMPLES.find((item) => item.id === action.id);
      if (!example) return state;
      const built = example.build();
      return { ...state, doc: built.doc, vocabulary: built.vocabulary, customPatterns: state.customPatterns };
    }
    case 'load-state':
      return action.state;
    case 'title':
      return { ...state, doc: { ...state.doc, title: action.title } };
    case 'add-claim': {
      const doc = { ...state.doc, claims: [...state.doc.claims, action.claim] };
      if (!doc.conclusionId) return { ...state, doc: { ...doc, conclusionId: action.claim.id } };
      return { ...state, doc };
    }
    case 'add-claims': {
      const doc = { ...state.doc, claims: [...state.doc.claims, ...action.claims] };
      return { ...state, doc };
    }
    case 'update-claim':
      return { ...state, doc: replaceClaim(state.doc, action.id, action.patch) };
    case 'remove-claim': {
      const claims = state.doc.claims.filter((claim) => claim.id !== action.id);
      const conclusionId = state.doc.conclusionId === action.id ? (claims[claims.length - 1]?.id ?? null) : state.doc.conclusionId;
      return { ...state, doc: { ...state.doc, claims, conclusionId } };
    }
    case 'set-conclusion':
      return { ...state, doc: { ...state.doc, conclusionId: action.id } };
    case 'move-claim': {
      const claims = [...state.doc.claims];
      const index = claims.findIndex((claim) => claim.id === action.id);
      const target = index + action.direction;
      if (index < 0 || target < 0 || target >= claims.length) return state;
      const [moved] = claims.splice(index, 1);
      claims.splice(target, 0, moved);
      return { ...state, doc: { ...state.doc, claims } };
    }
    case 'upsert-word':
      return {
        ...state,
        vocabulary: {
          ...state.vocabulary,
          words: { ...state.vocabulary.words, [action.word.symbol]: action.word },
        },
      };
    case 'remove-word': {
      const words = { ...state.vocabulary.words };
      delete words[action.symbol];
      return { ...state, vocabulary: { ...state.vocabulary, words } };
    }
    case 'upsert-thing':
      return {
        ...state,
        vocabulary: {
          ...state.vocabulary,
          constants: { ...state.vocabulary.constants, [action.thing.symbol]: action.thing },
        },
      };
    case 'remove-thing': {
      const constants = { ...state.vocabulary.constants };
      delete constants[action.symbol];
      return { ...state, vocabulary: { ...state.vocabulary, constants } };
    }
    case 'add-pattern': {
      const others = state.customPatterns.filter((pattern) => pattern.id !== action.pattern.id);
      return { ...state, customPatterns: [...others, action.pattern] };
    }
    case 'remove-pattern':
      return {
        ...state,
        customPatterns: state.customPatterns.filter((pattern) => pattern.id !== action.id),
      };
    case 'toggle-formulas':
      return { ...state, showFormulas: !state.showFormulas };
    default:
      return state;
  }
}
