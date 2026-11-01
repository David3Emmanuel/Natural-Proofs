import { describe, expect, it } from 'vitest';
import type { Sentence, Vocabulary, Word } from '../types';
import type { Formula } from '../logic/ast';
import { parseFormula } from '../logic/parser';
import { formulaKey } from '../logic/ast';
import { SHAPES, fillsFrom } from '../logic/shapes';
import type { Pattern } from '../surface/patterns';
import { SEED_PATTERNS, resolveOption, validatePattern } from '../surface/patterns';
import { realizeSentence } from '../surface/realize';
import { createWord, deriveForms, withPhrasing } from '../state/vocabulary';
import { negatePhrase, pluralize, swapNumber } from '../surface/plural';

function word(
  symbol: string,
  arity: 1 | 2,
  label: string,
  one: string,
  many: string,
  noun: string,
  nouns: string,
  passive?: string,
): Word {
  return { symbol, arity, label, one, many, noun, nouns, passive };
}

const vocabulary: Vocabulary = {
  words: {
    Man: word('Man', 1, 'man', 'is a man', 'are men', 'man', 'men'),
    Mortal: word('Mortal', 1, 'mortal', 'is mortal', 'are mortal', 'mortal', 'mortals'),
    Beard: word('Beard', 1, 'beard', 'has a beard', 'have beards', 'beard', 'beards'),
    Citizen: word('Citizen', 1, 'citizen', 'is a citizen', 'are citizens', 'citizen', 'citizens'),
    Voter: word('Voter', 1, 'voter', 'is a voter', 'are voters', 'voter', 'voters'),
    Loves: word('Loves', 2, 'loves', 'loves', 'loves', 'loves', 'loves', 'is loved by'),
    Wise: word('Wise', 1, 'wise', 'is wise', 'are wise', 'wise', 'wise'),
    Happy: word('Happy', 1, 'happy', 'is happy', 'are happy', 'happy', 'happy'),
  },
  constants: {
    socrates: { symbol: 'socrates', name: 'Socrates' },
    plato: { symbol: 'plato', name: 'Plato' },
  },
};

function pattern(id: string) {
  const found = SEED_PATTERNS.find((p) => p.id === id);
  if (!found) throw new Error(`missing pattern ${id}`);
  return found;
}

function sentenceOf(candidate: Pattern, fills: Record<string, string | Sentence>): Sentence {
  return {
    shape: candidate.shape,
    patternId: candidate.id,
    template: candidate.template,
    negated: candidate.negated,
    fills,
  };
}

function say(candidate: Pattern, fills: Record<string, string | Sentence>): string {
  return realizeSentence(sentenceOf(candidate, fills), vocabulary);
}

function formula(source: string): Formula {
  const result = parseFormula(source);
  if (!result.formula) throw new Error(source);
  return result.formula;
}

describe('word forms', () => {
  it('suggests the forms that go with the phrase about one thing', () => {
    expect(deriveForms('is a man')).toMatchObject({ many: 'are men', noun: 'man', nouns: 'men' });
    expect(deriveForms('has a beard')).toMatchObject({
      many: 'have beards',
      noun: 'beard',
      nouns: 'beards',
    });
    expect(deriveForms('is mortal')).toMatchObject({ many: 'are mortal', noun: 'mortal' });
  });

  it('creates a word with a workable default phrasing', () => {
    const created = createWord('apple', 'apple', 1);
    expect(created.one).toBe('is an apple');
    expect(created.many).toBe('are apples');
    expect(created.noun).toBe('apple');
    expect(created.nouns).toBe('apples');
  });

  it('recomputes the other forms when the phrasing changes', () => {
    const updated = withPhrasing(createWord('man', 'man', 1), 'has a beard');
    expect(updated.many).toBe('have beards');
    expect(updated.noun).toBe('beard');
  });

  it('keeps the word as the noun when the phrasing is a verb phrase', () => {
    const created = createWord('backstage', 'backstage pass holder', 1);
    const updated = withPhrasing(created, 'holds a backstage pass');
    expect(updated.noun).toBe('backstage pass holder');
    expect(updated.nouns).toBe('backstage pass holders');
    // With no noun in the phrase, the noun falls back to a readable description.
    expect(deriveForms('holds a backstage pass').noun).toBe('thing that holds a backstage pass');
  });

  it('handles plurals and negation without pretending to be a grammar engine', () => {
    expect(pluralize('philosophy')).toBe('philosophies');
    expect(pluralize('person')).toBe('people');
    expect(blocked('is a man')).toBe('is not a man');
    expect(blocked('has a beard')).toBe('does not have a beard');
    expect(blocked('loves')).toBe('does not love');
    expect(swapNumber('is a man')).toBe('are men');
  });
});

function blocked(phrase: string): string {
  return negatePhrase(phrase);
}

describe('seed patterns', () => {
  it('are all well formed', () => {
    for (const seed of SEED_PATTERNS) {
      expect(validatePattern(seed), seed.id).toEqual([]);
    }
  });

  it('say the common universal two ways', () => {
    expect(say(pattern('u.every'), { A: 'Man', B: 'Mortal' })).toBe('Every man is mortal.');
    expect(say(pattern('u.all'), { A: 'Man', B: 'Mortal' })).toBe('All men are mortal.');
  });

  it('work with a phrasing that is not a copula', () => {
    expect(say(pattern('u.every'), { A: 'Man', B: 'Beard' })).toBe('Every man has a beard.');
    expect(say(pattern('p.one'), { C: 'socrates', A: 'Beard' })).toBe('Socrates has a beard.');
    expect(say(pattern('p.not'), { C: 'socrates', A: 'Beard' })).toBe(
      'Socrates does not have a beard.',
    );
  });

  it('put the words in a different order for “only”', () => {
    const sentence = say(pattern('only.only'), { A: 'Voter', B: 'Citizen' });
    expect(sentence).toBe('Only citizens are voters.');
    const built = SHAPES.only.build(fillsFrom({ words: { A: 'Voter', B: 'Citizen' } }));
    expect(formulaKey(built)).toBe(formulaKey(formula('∀x(Voter(x) → Citizen(x))')));
  });

  it('negate an existence claim', () => {
    expect(say(pattern('en.some'), { A: 'Man', B: 'Mortal' })).toBe(
      'Some man is not mortal.',
    );
    expect(say(pattern('en.notevery'), { A: 'Man', B: 'Mortal' })).toBe(
      'Not every man is mortal.',
    );
  });

  it('combine whole sentences', () => {
    const wise = sentenceOf(pattern('p.one'), { C: 'socrates', A: 'Wise' });
    const happy = sentenceOf(pattern('p.one'), { C: 'socrates', A: 'Happy' });
    expect(say(pattern('c.if'), { P: wise, Q: happy })).toBe(
      'If Socrates is wise, then Socrates is happy.',
    );
    expect(say(pattern('c.and'), { P: wise, Q: happy })).toBe(
      'Socrates is wise, and Socrates is happy.',
    );
    // The parts are held inside the sentence; nothing outside it is needed.
    expect(say(pattern('c.not'), { P: wise })).toBe('It is not the case that Socrates is wise.');
  });

  it('says a definition as a biconditional', () => {
    expect(say(pattern('d.exactly'), { A: 'Man', B: 'Mortal' })).toBe(
      'A thing is a man exactly when it is mortal.',
    );
    expect(say(pattern('d.iff'), { A: 'Man', B: 'Mortal' })).toBe(
      'A thing is a man if and only if it is mortal.',
    );
  });

  it('read relations in both directions', () => {
    expect(say(pattern('r.active'), { C: 'socrates', R: 'Loves', D: 'plato' })).toBe(
      'Socrates loves Plato.',
    );
    expect(say(pattern('r.passive'), { C: 'socrates', R: 'Loves', D: 'plato' })).toBe(
      'Plato is loved by Socrates.',
    );
  });

  it('turn an ambiguous wording into a choice', () => {
    const ambiguous = pattern('un.plain');
    expect(ambiguous.ambiguity?.options).toHaveLength(2);
    const [none, notAll] = ambiguous.ambiguity!.options;
    const chosen = resolveOption(ambiguous, none);
    expect(chosen.shape).toBe('universalNegative');
    const other = resolveOption(ambiguous, notAll);
    expect(other.shape).toBe('existentialNegative');
    expect(say(other, { A: 'Man', B: 'Mortal' })).toBe('Not every man is mortal.');
  });
});

describe('custom patterns', () => {
  it('rejects a wording that says nothing about one of the parts', () => {
    const problems = validatePattern({ id: 'x', shape: 'universal', template: 'Every {A.noun} is fine' });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/never mentions/);
  });

  it('rejects a blank it cannot fill', () => {
    const problems = validatePattern({
      id: 'x',
      shape: 'universal',
      template: 'Every {A.noun} {B.banana}',
    });
    expect(problems.length).toBeGreaterThan(0);
  });

  it('accepts a wording that puts the parts in a different order', () => {
    const problems = validatePattern({
      id: 'x',
      shape: 'universal',
      template: 'Only {B.nouns} {A.many}',
    });
    expect(problems).toEqual([]);
  });
});

describe('shapes match the parser', () => {  it('builds predication, existential and identity', () => {
    expect(
      formulaKey(SHAPES.predication.build(fillsFrom({ words: { A: 'Man' }, constants: { C: 'socrates' } }))),
    ).toBe(formulaKey(formula('Man(socrates)')));
    expect(
      formulaKey(SHAPES.existential.build(fillsFrom({ words: { A: 'Man', B: 'Mortal' } }))),
    ).toBe(formulaKey(formula('∃x(Man(x) ∧ Mortal(x))')));
    expect(
      formulaKey(SHAPES.identity.build(fillsFrom({ constants: { C: 'socrates', D: 'plato' } }))),
    ).toBe(formulaKey(formula('socrates = plato')));
    expect(
      formulaKey(SHAPES.definition.build(fillsFrom({ words: { A: 'Man', B: 'Mortal' } }))),
    ).toBe(formulaKey(formula('∀x(Man(x) ↔ Mortal(x))')));
  });
});
