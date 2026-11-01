/** Shared vocabulary and surface types. Kept separate so that the logic layer
 * can describe formulas without depending on the app state. */

export type RoleId = 'A' | 'B' | 'C' | 'D' | 'R' | 'P' | 'Q';

export type ShapeId =
  | 'predication'
  | 'relation'
  | 'identity'
  | 'universal'
  | 'universalNegative'
  | 'existential'
  | 'existentialNegative'
  | 'only'
  | 'definition'
  | 'negation'
  | 'conjunction'
  | 'disjunction'
  | 'conditional'
  | 'biconditional';

export type RoleKind = 'word' | 'word2' | 'constant' | 'claim';

export interface RoleSpec {
  id: RoleId;
  kind: RoleKind;
  /** Plain-language prompt: "the thing described", "the property", … */
  prompt: string;
}

/**
 * How a vocabulary word reads. `one` is the whole phrase used after a singular
 * subject ("is a man", "has a beard"); for a two-place word it is the verb
 * phrase placed between the two names ("loves").
 */
export interface Word {
  symbol: string;
  arity: 1 | 2;
  label: string;
  one: string;
  many: string;
  noun: string;
  nouns: string;
  passive?: string;
}

export interface NamedThing {
  symbol: string;
  name: string;
}

export interface Vocabulary {
  words: Record<string, Word>;
  constants: Record<string, NamedThing>;
}

export type Fills = Record<string, string>;

/**
 * A sentence is a tree: a shape with its blanks filled by words, names, or
 * further sentences. Compound sentences hold their parts here rather than
 * pointing at other claims, so a part never becomes an assertion.
 */
export interface Sentence {
  shape: ShapeId;
  patternId: string;
  template: string;
  negated?: boolean;
  fills: Record<string, SentenceFill>;
}

export type SentenceFill = string | Sentence;

/** A phrase "book": what the describer needs in order to read a formula aloud. */
export interface PhraseBook {
  word(symbol: string): Word | undefined;
  thing(symbol: string): string;
}
