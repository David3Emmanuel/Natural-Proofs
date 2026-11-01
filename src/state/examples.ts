import type { Vocabulary, Word } from '../types';
import type { Claim, ArgumentDoc } from './argument';
import { newClaim } from './argument';
import { materialize } from './argument';
import { createWord, withPhrasing } from './vocabulary';
import { SEED_PATTERNS } from '../surface/patterns';
import type { ShapeId } from '../types';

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

interface ClaimSpec {
  id: string;
  shape: ShapeId;
  patternId: string;
  fills: Record<string, string>;
}

/** The example specs list premises first and the conclusion last. */
function documentWith(title: string, claims: Claim[], conclusionId: string): ArgumentDoc {
  return {
    title,
    definitions: [],
    premises: claims.filter((claim) => claim.id !== conclusionId),
    conclusions: claims.filter((claim) => claim.id === conclusionId),
  };
}

function claimsFrom(vocabulary: Vocabulary, specs: ClaimSpec[]): Claim[] {
  const claims: Claim[] = [];
  for (const spec of specs) {
    const pattern = SEED_PATTERNS.find((p) => p.id === spec.patternId);
    if (!pattern) throw new Error(`example uses unknown pattern ${spec.patternId}`);
    const sentence = {
      shape: spec.shape,
      patternId: pattern.id,
      template: pattern.template,
      negated: pattern.negated,
      fills: spec.fills,
    };
    const result = materialize(sentence, vocabulary);
    if ('error' in result) throw new Error(`example could not be built: ${result.error}`);
    claims.push(
      newClaim({
        id: spec.id,
        text: result.text,
        formula: result.formula,
        source: 'built',
        sentence,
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
        { id: 'c1', shape: 'universal', patternId: 'u.every', fills: { A: 'Man', B: 'Mortal' } },
        { id: 'c2', shape: 'predication', patternId: 'p.one', fills: { C: 'socrates', A: 'Man' } },
        { id: 'c3', shape: 'predication', patternId: 'p.one', fills: { C: 'socrates', A: 'Mortal' } },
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
        { id: 'c1', shape: 'predication', patternId: 'p.one', fills: { C: 'socrates', A: 'Man' } },
        { id: 'c2', shape: 'predication', patternId: 'p.one', fills: { C: 'socrates', A: 'Mortal' } },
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
        { id: 'c1', shape: 'universal', patternId: 'u.every', fills: { A: 'Greek', B: 'Man' } },
        { id: 'c2', shape: 'universal', patternId: 'u.every', fills: { A: 'Man', B: 'Mortal' } },
        { id: 'c3', shape: 'universal', patternId: 'u.every', fills: { A: 'Greek', B: 'Mortal' } },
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
          shape: 'identity',
          patternId: 'i.same',
          fills: { C: 'morningStar', D: 'eveningStar' },
        },
        {
          id: 'c2',
          shape: 'predication',
          patternId: 'p.one',
          fills: { C: 'morningStar', A: 'Bright' },
        },
        {
          id: 'c3',
          shape: 'predication',
          patternId: 'p.one',
          fills: { C: 'eveningStar', A: 'Bright' },
        },
      ]);
      return { doc: documentWith('The morning star', claims, 'c3'), vocabulary };
    },
  },
];

export function exampleById(id: string): Example | undefined {
  return EXAMPLES.find((example) => example.id === id);
}
