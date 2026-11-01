import type { NamedThing, Vocabulary, Word } from '../types';
import type { ArgumentDoc, Claim, ClaimListId } from './argument';
import { claimsOf, withList } from './argument';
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
  | { type: 'add-claim'; list: ClaimListId; claim: Claim }
  | { type: 'add-claims'; list: ClaimListId; claims: Claim[] }
  | { type: 'update-claim'; list: ClaimListId; id: string; patch: Partial<Claim> }
  | { type: 'remove-claim'; list: ClaimListId; id: string }
  | { type: 'move-claim'; list: ClaimListId; id: string; direction: -1 | 1 }
  | { type: 'transfer-claim'; from: ClaimListId; to: ClaimListId; id: string }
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

function updateList(
  doc: ArgumentDoc,
  list: ClaimListId,
  change: (claims: Claim[]) => Claim[],
): ArgumentDoc {
  return withList(doc, list, change(claimsOf(doc, list)));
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
    case 'add-claim':
      return { ...state, doc: updateList(state.doc, action.list, (claims) => [...claims, action.claim]) };
    case 'add-claims':
      return {
        ...state,
        doc: updateList(state.doc, action.list, (claims) => [...claims, ...action.claims]),
      };
    case 'update-claim':
      return {
        ...state,
        doc: updateList(state.doc, action.list, (claims) =>
          claims.map((claim) => (claim.id === action.id ? { ...claim, ...action.patch } : claim)),
        ),
      };
    case 'remove-claim':
      return {
        ...state,
        doc: updateList(state.doc, action.list, (claims) =>
          claims.filter((claim) => claim.id !== action.id),
        ),
      };
    case 'move-claim':
      return {
        ...state,
        doc: updateList(state.doc, action.list, (claims) => {
          const index = claims.findIndex((claim) => claim.id === action.id);
          const target = index + action.direction;
          if (index < 0 || target < 0 || target >= claims.length) return claims;
          const next = [...claims];
          const [moved] = next.splice(index, 1);
          next.splice(target, 0, moved);
          return next;
        }),
      };
    case 'transfer-claim': {
      if (action.from === action.to) return state;
      // A definition stays a definition: only premises and conclusions move.
      if (action.from === 'definitions' || action.to === 'definitions') return state;
      const from = claimsOf(state.doc, action.from);
      const claim = from.find((item) => item.id === action.id);
      if (!claim) return state;
      const without = withList(state.doc, action.from, from.filter((item) => item.id !== action.id));
      const to = claimsOf(without, action.to);
      return { ...state, doc: withList(without, action.to, [...to, claim]) };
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
