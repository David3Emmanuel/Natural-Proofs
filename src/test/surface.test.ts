import { describe, expect, it } from 'vitest';
import type { Predicate, Sentence, Term, Vocabulary } from '../types';
import { createWord, withPhrasing } from '../state/vocabulary';
import { materialize } from '../state/argument';
import { objectWordingOptions, sentenceWordingOptions, subjectWordingOptions } from '../surface/realize';

function makeVocabulary(): Vocabulary {
  const words: Vocabulary['words'] = {};
  const add = (symbol: string, label: string, one: string, extra: Partial<Vocabulary['words'][string]> = {}) => {
    let word = createWord(symbol, label, 1);
    word = withPhrasing(word, one);
    words[symbol] = { ...word, ...extra };
  };
  add('Man', 'man', 'is a man', { many: 'are men', noun: 'man', nouns: 'men' });
  add('Mortal', 'mortal', 'is mortal');
  add('Greek', 'Greek', 'is a Greek', { many: 'are Greeks', noun: 'Greek', nouns: 'Greeks' });
  add('Rich', 'rich', 'is rich', { noun: 'rich person', nouns: 'rich people' });
  add('Depressed', 'depressed', 'is depressed');
  add('Sad', 'sad', 'is sad');
  add('Interest', 'interest', 'has interest');
  add('Happy', 'happy', 'is happy');
  add('Nepo', 'nepo baby', 'is a nepo baby', {
    many: 'are nepo babies',
    noun: 'nepo baby',
    nouns: 'nepo babies',
  });
  words.PaysMoreTaxThan = {
    symbol: 'PaysMoreTaxThan',
    arity: 2,
    label: 'pays more tax than',
    one: 'pays more tax than',
    many: 'pay more tax than',
    noun: 'taxpayer',
    nouns: 'taxpayers',
  };
  words.Knows = {
    ...createWord('Knows', 'knows', 2),
    one: 'knows',
    passive: 'is known by',
  };
  return {
    words,
    constants: {
      socrates: { symbol: 'socrates', name: 'Socrates' },
      plato: { symbol: 'plato', name: 'Plato' },
      david: { symbol: 'david', name: 'David' },
    },
  };
}

const vocabulary = makeVocabulary();
const name = (symbol: string): Term => ({ kind: 'name', symbol });
const np = (
  quantifier: 'every' | 'some' | 'no',
  variable: string,
  where?: Predicate,
  wording?: string,
): Extract<Term, { kind: 'np' }> => ({
  kind: 'np',
  quantifier,
  variable,
  where,
  wording,
});
const atom = (pred: string, objects: Term[] = []): Predicate => ({ kind: 'atom', pred, objects });
const not = (inner: Predicate): Predicate => ({ kind: 'not', inner });
const about = (subject: Term, predicate: Predicate, wording?: string): Sentence => ({
  kind: 'predication',
  subject,
  predicate,
  wording,
});

function say(sentence: Sentence): string {
  const built = materialize(sentence, vocabulary);
  if ('error' in built) throw new Error(built.error);
  return built.text;
}

describe('sentences about one thing or a kind', () => {
  it('says a predication', () => {
    expect(say(about(name('socrates'), atom('Mortal')))).toBe('Socrates is mortal.');
  });

  it('says a universal', () => {
    expect(say(about(np('every', 'x', atom('Man')), atom('Mortal')))).toBe('Every man is mortal.');
  });

  it('agrees with a plural subject', () => {
    expect(say(about(np('every', 'x', atom('Man'), 'all-nouns'), atom('Mortal')))).toBe(
      'All men are mortal.',
    );
  });

  it('says a relative restriction', () => {
    expect(
      say(about(np('every', 'x', atom('Depressed'), 'everyone-who'), atom('Mortal'))),
    ).toBe('Everyone who is depressed is mortal.');
  });

  it('says an existential and a negative', () => {
    expect(say(about(np('some', 'x', atom('Man')), atom('Mortal')))).toBe('Some man is mortal.');
    expect(say(about(np('no', 'x', atom('Man')), atom('Mortal')))).toBe('No man is mortal.');
  });

  it('says the bare quantifiers', () => {
    expect(say(about(np('some', 'x'), not(atom('Mortal'))))).toBe('Something is not mortal.');
    expect(say(about(np('no', 'x'), atom('Mortal')))).toBe('Nothing is mortal.');
    expect(say(about(np('every', 'x'), atom('Mortal')))).toBe('Everything is mortal.');
  });

  it('says a self-relation', () => {
    expect(
      say(about(np('no', 'x'), atom('PaysMoreTaxThan', [{ kind: 'var', name: 'x' }]))),
    ).toBe('Nothing pays more tax than itself.');
  });

  it('says a plural self-relation', () => {
    expect(
      say(
        about(
          np('every', 'x', atom('Man'), 'all-nouns'),
          atom('PaysMoreTaxThan', [{ kind: 'var', name: 'x' }]),
        ),
      ),
    ).toBe('All men pay more tax than themselves.');
  });

  it('says a relation, active and passive', () => {
    expect(say(about(name('socrates'), atom('Knows', [name('plato')])))).toBe(
      'Socrates knows Plato.',
    );
    expect(
      say(
        about(name('plato'), {
          kind: 'atom',
          pred: 'Knows',
          objects: [name('socrates')],
          passive: true,
        }),
      ),
    ).toBe('Plato is known by Socrates.');
  });

  it('says an object noun phrase and quantifies it', () => {
    const sentence = about(name('david'), atom('Knows', [np('some', 'y', atom('Rich'))]));
    expect(say(sentence)).toBe('David knows a rich person.');
    const built = materialize(sentence, vocabulary);
    if ('error' in built) throw new Error(built.error);
    expect(built.formula).toBeTruthy();
  });

  it('says a compound restriction', () => {
    expect(
      say(
        about(
          np('every', 'x', { kind: 'and', left: atom('Man'), right: atom('Knows', [name('plato')]) }),
          atom('Mortal'),
        ),
      ),
    ).toBe('Everyone who is a man and knows Plato is mortal.');
  });

  it('shares the copula in a compound predicate', () => {
    expect(say(about(name('socrates'), { kind: 'and', left: atom('Mortal'), right: atom('Greek') }))).toBe(
      'Socrates is both mortal and a Greek.',
    );
  });

  it('joins predicates with different copulas in full', () => {
    expect(
      say(about(name('david'), { kind: 'and', left: atom('Sad'), right: not(atom('Interest')) })),
    ).toBe('David is sad and does not have interest.');
  });

  it('says "only" as a predication wording', () => {
    expect(
      say(about(np('every', 'x', atom('Mortal')), atom('Man'), 'only')),
    ).toBe('Only men are mortal.');
  });
});

describe('definitions', () => {
  it('says a definition with a relational criterion', () => {
    const sentence: Sentence = {
      kind: 'definition',
      defined: 'Nepo',
      variable: 'x',
      body: atom('Knows', [np('some', 'y', atom('Rich'))]),
    };
    expect(say(sentence)).toBe(
      'A thing is a nepo baby exactly when it knows a rich person.',
    );
  });

  it('says a definition with a compound criterion', () => {
    const sentence: Sentence = {
      kind: 'definition',
      defined: 'Nepo',
      variable: 'x',
      body: { kind: 'and', left: atom('Sad'), right: not(atom('Interest')) },
    };
    expect(say(sentence)).toBe(
      'A thing is a nepo baby exactly when it is sad and does not have interest.',
    );
  });

  it('says a definition the other way', () => {
    const sentence: Sentence = {
      kind: 'definition',
      defined: 'Nepo',
      variable: 'x',
      body: atom('Rich'),
      wording: 'thing-iff',
    };
    expect(say(sentence)).toBe('A thing is a nepo baby if and only if it is rich.');
  });
});

describe('joining sentences', () => {
  it('joins with and, or, if and iff', () => {
    const left = about(name('socrates'), atom('Mortal'));
    const right = about(name('plato'), atom('Happy'));
    expect(say({ kind: 'and', left, right })).toBe('Socrates is mortal, and Plato is happy.');
    expect(say({ kind: 'or', left, right })).toBe('Socrates is mortal, or Plato is happy.');
    expect(say({ kind: 'impl', left, right })).toBe('If Socrates is mortal, then Plato is happy.');
    expect(say({ kind: 'iff', left, right })).toBe(
      'Socrates is mortal if and only if Plato is happy.',
    );
  });

  it('denies a whole sentence', () => {
    expect(say({ kind: 'not', inner: about(name('socrates'), atom('Mortal')) })).toBe(
      'It is not the case that Socrates is mortal.',
    );
  });
});

describe('wording choices', () => {
  it('offers subject wordings that apply', () => {
    const texts = subjectWordingOptions(np('every', 'x', atom('Man')), vocabulary).map(
      (option) => option.text,
    );
    expect(texts).toContain('Every man');
    expect(texts).toContain('All men');
    expect(texts).toContain('Everyone who is a man');
  });

  it('offers object wordings that apply', () => {
    const texts = objectWordingOptions(np('some', 'x', atom('Rich')), vocabulary).map(
      (option) => option.text,
    );
    expect(texts).toContain('a rich person');
    expect(texts).toContain('someone who is rich');
  });

  it('lists the sentence wordings', () => {
    const texts = sentenceWordingOptions(about(name('socrates'), atom('Mortal')), vocabulary).map(
      (option) => option.text,
    );
    expect(texts).toEqual(['Socrates is mortal.']);
  });

  it('explains a missing word instead of building', () => {
    const built = materialize(about(name('socrates'), atom('Unknown')), vocabulary);
    expect('error' in built && built.error).toContain('Unknown');
  });
});

describe('missing forms', () => {
  it('keeps an unavailable wording out of the list', () => {
    const texts = subjectWordingOptions(np('every', 'x', { kind: 'and', left: atom('Man'), right: atom('Rich') }), vocabulary).map(
      (option) => option.id,
    );
    expect(texts).not.toContain('every-noun');
    expect(texts).toContain('everyone-who');
  });

  it('says what a passive relation needs', () => {
    const noPassive: Vocabulary = {
      ...vocabulary,
      words: { ...vocabulary.words, Knows: { ...vocabulary.words.Knows, passive: undefined } },
    };
    const built = materialize(
      about(name('plato'), { kind: 'atom', pred: 'Knows', objects: [name('socrates')], passive: true }),
      noPassive,
    );
    expect('error' in built && built.error).toContain('passive');
  });
});
