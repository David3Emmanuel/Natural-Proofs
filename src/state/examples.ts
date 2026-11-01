import type { Predicate, Sentence, Term, Vocabulary, Word } from '../types';
import type { Claim, ArgumentDoc } from './argument';
import { newClaim, materialize } from './argument';
import { createWord, withPhrasing } from './vocabulary';

export interface Example {
  id: string;
  name: string;
  description: string;
  build(): { doc: ArgumentDoc; vocabulary: Vocabulary };
}

interface WordSpec {
  symbol: string;
  label: string;
  arity?: 1 | 2;
  one?: string;
  many?: string;
  passive?: string;
}

function vocabularyFrom(words: WordSpec[], things: Array<{ symbol: string; name: string }>): Vocabulary {
  const vocabulary: Vocabulary = { words: {}, constants: {} };
  for (const spec of words) {
    let word: Word = createWord(spec.symbol, spec.label, spec.arity ?? 1);
    if (spec.one) word = withPhrasing(word, spec.one);
    if (spec.many) word = { ...word, many: spec.many };
    if (spec.passive) word = { ...word, passive: spec.passive };
    vocabulary.words[spec.symbol] = word;
  }
  for (const thing of things) vocabulary.constants[thing.symbol] = thing;
  return vocabulary;
}

const name = (symbol: string): Term => ({ kind: 'name', symbol });
const np = (quantifier: 'every' | 'some' | 'no', variable: string, where?: Predicate): Term => ({
  kind: 'np',
  quantifier,
  variable,
  where,
});
const atom = (pred: string, objects: Term[] = []): Predicate => ({ kind: 'atom', pred, objects });
const predication = (subject: Term, predicate: Predicate, wording?: string): Sentence => ({
  kind: 'predication',
  subject,
  predicate,
  wording,
});

/** The example specs list premises first and the conclusion last. */
function documentWith(title: string, claims: Claim[], conclusionId: string): ArgumentDoc {
  return {
    title,
    definitions: [],
    premises: claims.filter((claim) => claim.id !== conclusionId),
    conclusions: claims.filter((claim) => claim.id === conclusionId),
  };
}

interface ClaimSpec {
  id: string;
  sentence: Sentence;
}

function claimsFrom(vocabulary: Vocabulary, specs: ClaimSpec[]): Claim[] {
  const claims: Claim[] = [];
  for (const spec of specs) {
    const result = materialize(spec.sentence, vocabulary);
    if ('error' in result) throw new Error(`example could not be built: ${result.error}`);
    claims.push(
      newClaim({
        id: spec.id,
        text: result.text,
        formula: result.formula,
        source: 'built',
        sentence: spec.sentence,
      }),
    );
  }
  return claims;
}

export const EXAMPLES: Example[] = [
  {
    id: 'socrates',
    name: 'Socrates is mortal',
    description: 'The argument everyone starts with, with every premise in place.',
    build() {
      const vocabulary = vocabularyFrom(
        [
          { symbol: 'Man', label: 'man' },
          { symbol: 'Mortal', label: 'mortal', one: 'is mortal' },
        ],
        [{ symbol: 'socrates', name: 'Socrates' }],
      );
      const claims = claimsFrom(vocabulary, [
        { id: 'c1', sentence: predication(np('every', 'x', atom('Man')), atom('Mortal')) },
        { id: 'c2', sentence: predication(name('socrates'), atom('Man')) },
        { id: 'c3', sentence: predication(name('socrates'), atom('Mortal')) },
      ]);
      return { doc: documentWith('Socrates is mortal', claims, 'c3'), vocabulary };
    },
  },
  {
    id: 'socrates-gap',
    name: 'Socrates, one premise short',
    description: 'The same argument without the general statement, to see what is missing.',
    build() {
      const vocabulary = vocabularyFrom(
        [
          { symbol: 'Man', label: 'man' },
          { symbol: 'Mortal', label: 'mortal', one: 'is mortal' },
        ],
        [{ symbol: 'socrates', name: 'Socrates' }],
      );
      const claims = claimsFrom(vocabulary, [
        { id: 'c1', sentence: predication(name('socrates'), atom('Man')) },
        { id: 'c2', sentence: predication(name('socrates'), atom('Mortal')) },
      ]);
      return { doc: documentWith('Socrates is mortal', claims, 'c2'), vocabulary };
    },
  },
  {
    id: 'syllogism',
    name: 'Greeks, men and mortals',
    description: 'Two general statements, and a general conclusion that follows from them.',
    build() {
      const vocabulary = vocabularyFrom(
        [
          { symbol: 'Greek', label: 'Greek', one: 'is a Greek', many: 'are Greeks' },
          { symbol: 'Man', label: 'man' },
          { symbol: 'Mortal', label: 'mortal', one: 'is mortal' },
        ],
        [],
      );
      const claims = claimsFrom(vocabulary, [
        { id: 'c1', sentence: predication(np('every', 'x', atom('Greek')), atom('Man')) },
        { id: 'c2', sentence: predication(np('every', 'x', atom('Man')), atom('Mortal')) },
        { id: 'c3', sentence: predication(np('every', 'x', atom('Greek')), atom('Mortal')) },
      ]);
      return { doc: documentWith('Greeks, men and mortals', claims, 'c3'), vocabulary };
    },
  },
  {
    id: 'morning-star',
    name: 'The morning star',
    description: 'Two names for one thing, and a property that travels with it.',
    build() {
      const vocabulary = vocabularyFrom(
        [{ symbol: 'Bright', label: 'bright', one: 'is bright' }],
        [
          { symbol: 'morningStar', name: 'the morning star' },
          { symbol: 'eveningStar', name: 'the evening star' },
        ],
      );
      const claims = claimsFrom(vocabulary, [
        {
          id: 'c1',
          sentence: predication(name('morningStar'), atom('=', [name('eveningStar')])),
        },
        { id: 'c2', sentence: predication(name('morningStar'), atom('Bright')) },
        { id: 'c3', sentence: predication(name('eveningStar'), atom('Bright')) },
      ]);
      return { doc: documentWith('The morning star', claims, 'c3'), vocabulary };
    },
  },
];

export function exampleById(id: string): Example | undefined {
  return EXAMPLES.find((example) => example.id === id);
}
