/** Shared vocabulary and surface types. Kept separate so that the logic layer
 * can describe formulas without depending on the app state. */

/** Legacy sentence shapes, kept only for reading documents saved before version 6. */
export type ShapeId =
  | 'predication'
  | 'relation'
  | 'identity'
  | 'universal'
  | 'universalNegative'
  | 'existential'
  | 'existentialNegative'
  | 'everything'
  | 'something'
  | 'nothing'
  | 'somethingNot'
  | 'only'
  | 'definition'
  | 'negation'
  | 'conjunction'
  | 'disjunction'
  | 'conditional'
  | 'biconditional';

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

/**
 * A term in a sentence: a name, a variable bound by a quantifier, or a noun
 * phrase with its own quantifier and an optional restriction.
 */
export type Term =
  | { kind: 'name'; symbol: string }
  | { kind: 'var'; name: string }
  | {
      kind: 'np';
      quantifier: 'every' | 'some' | 'no';
      variable: string;
      /** Restriction over the variable: "man", "who is depressed". */
      where?: Predicate;
      wording?: string;
    };

/**
 * A predicate phrase over the subject: a word (with any objects), or
 * not/and/or over predicates. Its first argument is always the subject.
 */
export type Predicate =
  | {
      kind: 'atom';
      pred: string;
      objects: Term[];
      /** For a two-place word: the subject is the patient ("is known by"). */
      passive?: boolean;
      wording?: string;
    }
  | { kind: 'not'; inner: Predicate; wording?: string }
  | { kind: 'and' | 'or'; left: Predicate; right: Predicate; wording?: string };

/**
 * A sentence: subject and predicate, a definition, or a connective between
 * sentences. `wording` names the phrasing used for this node.
 */
export type Sentence =
  | { kind: 'predication'; subject: Term; predicate: Predicate; wording?: string }
  | { kind: 'definition'; defined: string; variable: string; body: Predicate; wording?: string }
  | { kind: 'not'; inner: Sentence; wording?: string }
  | { kind: 'and' | 'or' | 'impl' | 'iff'; left: Sentence; right: Sentence; wording?: string };

/** A phrase "book": what the describer needs in order to read a formula aloud. */
export interface PhraseBook {
  word(symbol: string): Word | undefined;
  thing(symbol: string): string;
}
