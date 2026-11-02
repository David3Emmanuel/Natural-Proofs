import { describe, expect, it } from 'vitest';
import type { Formula } from '../logic/ast';
import { Not, collectSignature, formulaKey, isClosed } from '../logic/ast';
import { parseFormula } from '../logic/parser';
import { pretty } from '../logic/pretty';
import { findSituation } from '../logic/search';
import { evaluate, isCountermodel } from '../logic/eval';
import { checkArgument, checkConclusion } from '../logic/entailment';
import { generateCandidates, suggestAssumptions } from '../logic/abduction';
import { describeSentence } from '../logic/describe';
import { sentenceFormula } from '../logic/phrase';
import type { PhraseBook, Predicate, Sentence, Term, Vocabulary, Word } from '../types';

function formula(source: string): Formula {
  const result = parseFormula(source);
  if (!result.formula) {
    throw new Error(`could not parse ${source}: ${result.issues.map((i) => i.message).join('; ')}`);
  }
  return result.formula;
}

function verify(verdict: ReturnType<typeof checkArgument>, premises: Formula[], conclusion: Formula): void {
  if (verdict.status === 'invalid') {
    expect(verdict.models.length).toBeGreaterThan(0);
    for (const model of verdict.models) {
      expect(isCountermodel(model, premises, conclusion)).toBe(true);
    }
  }
}

function words(): Vocabulary {
  const word = (symbol: string, label: string, one: string, many: string, noun: string, nouns: string): Word => ({
    symbol,
    arity: 1,
    label,
    one,
    many,
    noun,
    nouns,
  });
  return {
    words: {
      Man: word('Man', 'man', 'is a man', 'are men', 'man', 'men'),
      Mortal: word('Mortal', 'mortal', 'is mortal', 'are mortal', 'mortal', 'mortals'),
      Greek: word('Greek', 'Greek', 'is a Greek', 'are Greeks', 'Greek', 'Greeks'),
      Wise: word('Wise', 'wise', 'is wise', 'are wise', 'wise', 'wise'),
    },
    constants: {
      socrates: { symbol: 'socrates', name: 'Socrates' },
      plato: { symbol: 'plato', name: 'Plato' },
    },
  };
}

function book(vocabulary: Vocabulary): PhraseBook {
  return {
    word: (symbol) => vocabulary.words[symbol],
    thing: (symbol) => vocabulary.constants[symbol]?.name ?? symbol,
  };
}

describe('parsing', () => {
  it('reads quantifiers, connectives and brackets with the expected precedence', () => {
    expect(pretty(formula('P & Q | R'))).toBe('P ∧ Q ∨ R');
    expect(pretty(formula('P & (Q | R)'))).toBe('P ∧ (Q ∨ R)');
    expect(pretty(formula('P -> Q -> R'))).toBe('P → Q → R');
    expect(pretty(formula('~P & Q'))).toBe('¬P ∧ Q');
    expect(pretty(formula('all x (Man(x) -> Mortal(x))'))).toBe('∀x.(Man(x) → Mortal(x))');
  });

  it('accepts unicode and ascii alike', () => {
    expect(formulaKey(formula('∀x(Man(x) → Mortal(x))'))).toBe(formulaKey(formula('all x (Man(x) -> Mortal(x))')));
    expect(formulaKey(formula('∃x ¬P(x)'))).toBe(formulaKey(formula('exists x ~P(x)')));
  });

  it('keeps names distinct from bound variables', () => {
    const parsed = formula('∀x R(x, socrates)');
    const body = parsed.kind === 'all' ? parsed.f : parsed;
    expect(body.kind).toBe('atom');
    if (body.kind === 'atom') {
      expect(body.args[0].kind).toBe('var');
      expect(body.args[1].kind).toBe('const');
    }
  });

  it('reports where a formula stopped making sense', () => {
    const result = parseFormula('∀x(');
    expect(result.formula).toBeNull();
    expect(result.issues[0]?.message).toMatch(/bracket|sentence|expected/i);
  });

  it('warns when a quantifier covers less than it looks like', () => {
    const result = parseFormula('∀x P(x) & Q(x)');
    expect(result.formula).not.toBeNull();
    expect(result.hints.some((h) => h.message.includes('covers only'))).toBe(true);
  });

  it('notices a variable that nothing binds', () => {
    const result = parseFormula('P(x)');
    expect(result.hints.some((h) => h.message.includes('looks like a variable'))).toBe(true);
  });
});

describe('situations', () => {
  it('finds a model with exactly two objects when one will not do', () => {
    const distinct = formula('∃x ∃y ¬(x = y)');
    expect(findSituation([distinct], { maxObjects: 1 }).models).toHaveLength(0);
    expect(findSituation([distinct], { maxObjects: 2 }).models.length).toBeGreaterThan(0);
  });

  it('builds models that satisfy the formula', () => {
    const forms = [formula('∀x(Man(x) → Mortal(x))'), formula('Man(socrates)')];
    const outcome = findSituation(forms, { maxObjects: 2 });
    expect(outcome.models.length).toBeGreaterThan(0);
    for (const model of outcome.models) {
      for (const form of forms) expect(evaluate(form, model)).toBe(true);
    }
  });

  it('enumerates the denotation of names when equality is involved', () => {
    const model = findSituation([formula('a = b'), formula('P(a)')], { maxObjects: 1 });
    expect(model.models.some((m) => m.consts.a === m.consts.b)).toBe(true);
  });
});

describe('entailment', () => {
  const cases: Array<{
    name: string;
    premises: string[];
    conclusion: string;
    expected: 'valid' | 'invalid' | 'inconsistent' | 'unknown';
  }> = [
    {
      name: 'Socrates',
      premises: ['Man(socrates)', '∀x(Man(x) → Mortal(x))'],
      conclusion: 'Mortal(socrates)',
      expected: 'valid',
    },
    {
      name: 'Socrates with the general premise missing',
      premises: ['Man(socrates)'],
      conclusion: 'Mortal(socrates)',
      expected: 'invalid',
    },
    {
      name: 'modus ponens',
      premises: ['P', 'P → Q'],
      conclusion: 'Q',
      expected: 'valid',
    },
    {
      name: 'modus tollens',
      premises: ['P → Q', '¬Q'],
      conclusion: '¬P',
      expected: 'valid',
    },
    {
      name: 'affirming the consequent',
      premises: ['P → Q', 'Q'],
      conclusion: 'P',
      expected: 'invalid',
    },
    {
      name: 'denying the antecedent',
      premises: ['P → Q', '¬P'],
      conclusion: '¬Q',
      expected: 'invalid',
    },
    {
      name: 'a syllogism',
      premises: ['∀x(Greek(x) → Man(x))', '∀x(Man(x) → Mortal(x))'],
      conclusion: '∀x(Greek(x) → Mortal(x))',
      expected: 'valid',
    },
    {
      name: 'existential instantiation',
      premises: ['∀x(Man(x) → Mortal(x))', '∃x Man(x)'],
      conclusion: '∃x Mortal(x)',
      expected: 'valid',
    },
    {
      name: 'the converse of a general statement',
      premises: ['∀x(Man(x) → Mortal(x))'],
      conclusion: '∀x(Mortal(x) → Man(x))',
      expected: 'invalid',
    },
    {
      name: 'an argument that swaps the two names',
      premises: ['Loves(a, b)'],
      conclusion: 'Loves(b, a)',
      expected: 'invalid',
    },
    {
      name: 'identity substitution',
      premises: ['a = b', 'P(a)'],
      conclusion: 'P(b)',
      expected: 'valid',
    },
    {
      name: 'transitivity of a relation',
      premises: ['∀x ∀y ∀z((R(x, y) ∧ R(y, z)) → R(x, z))', 'R(a, b)', 'R(b, c)'],
      conclusion: 'R(a, c)',
      expected: 'valid',
    },
    {
      name: 'nothing follows from a contradiction in a useful way',
      premises: ['P', '¬P'],
      conclusion: 'Q',
      expected: 'inconsistent',
    },
    {
      name: 'a tautology',
      premises: [],
      conclusion: 'P ∨ ¬P',
      expected: 'valid',
    },
  ];

  for (const testCase of cases) {
    it(`${testCase.name} → ${testCase.expected}`, () => {
      const premises = testCase.premises.map(formula);
      const conclusion = formula(testCase.conclusion);
      const verdict = checkArgument(premises, conclusion, { maxObjects: 4 });
      expect(verdict.status).toBe(testCase.expected);
      verify(verdict, premises, conclusion);
    });
  }

  it('never calls an invalid argument valid', () => {
    const premises = ['P → Q', 'Q'].map(formula);
    const conclusion = formula('P');
    const verdict = checkArgument(premises, conclusion);
    expect(verdict.status).not.toBe('valid');
  });

  it('answers must-be-true, must-be-false and undetermined without a written negation', () => {
    const premises = [
      formula('∀x(Backstage(x) → VIP(x))'),
      formula('∀x(Volunteer(x) → ¬Backstage(x))'),
      formula('VIP(priya)'),
      formula('Volunteer(marco)'),
    ];

    const mustTrue = checkConclusion(premises, formula('¬Backstage(marco)'));
    expect(mustTrue.status).toBe('must-be-true');
    expect(mustTrue.negative).toBeNull();

    const mustFalse = checkConclusion(premises, formula('∃x(Backstage(x) ∧ ¬VIP(x))'));
    expect(mustFalse.status).toBe('must-be-false');
    expect(mustFalse.negative?.status).toBe('valid');

    const undetermined = checkConclusion(premises, formula('Backstage(priya)'));
    expect(undetermined.status).toBe('undetermined');
    expect(undetermined.positive.status).toBe('invalid');
    expect(undetermined.negative?.status).toBe('invalid');
  });

  it('reports contradictory premises once, whatever the conclusion', () => {
    const check = checkConclusion([formula('P'), formula('¬P')], formula('Q'));
    expect(check.status).toBe('inconsistent');
    expect(check.negative).toBeNull();
  });

  it('decides tautologies and contradictions against empty premises', () => {
    expect(checkConclusion([], formula('P ∨ ¬P')).status).toBe('must-be-true');
    expect(checkConclusion([], formula('P ∧ ¬P')).status).toBe('must-be-false');
  });
});

describe('hidden assumptions', () => {
  it('suggests the general premise that the Socrates argument is missing', () => {
    const premises = [formula('Man(socrates)')];
    const conclusion = formula('Mortal(socrates)');
    const verdict = checkArgument(premises, conclusion);
    expect(verdict.status).toBe('invalid');
    if (verdict.status !== 'invalid') return;

    const signature = collectSignature([...premises, conclusion]);
    const result = suggestAssumptions(premises, conclusion, verdict.models, signature);
    const readings = result.singles.map((s) => describeSentence(s.formula, book(words())));
    expect(readings).toContain('Every man is mortal.');
    expect(readings[0]).toBe('Every man is mortal.');
  });

  it('proposes a premise whose consequent is negative', () => {
    const premises = [formula('CanAutomate(coding)')];
    const conclusion = formula('¬Needed(coding)');
    const verdict = checkArgument(premises, conclusion);
    expect(verdict.status).toBe('invalid');
    if (verdict.status !== 'invalid') return;

    const signature = collectSignature([...premises, conclusion]);
    const result = suggestAssumptions(premises, conclusion, verdict.models, signature, { maxChecks: 200 });
    const keys = result.singles.map((suggestion) => formulaKey(suggestion.formula));
    expect(keys).toContain(formulaKey(formula('∀x(CanAutomate(x) → ¬Needed(x))')));
  });

  it('proposes a premise that combines two conditions', () => {
    const premises = [formula('Automatable(coding)'), formula('TakesYears(coding)')];
    const conclusion = formula('¬Worth(coding)');
    const verdict = checkArgument(premises, conclusion);
    expect(verdict.status).toBe('invalid');
    if (verdict.status !== 'invalid') return;

    const signature = collectSignature([...premises, conclusion]);
    const result = suggestAssumptions(premises, conclusion, verdict.models, signature, { maxChecks: 200 });
    const keys = result.singles.map((suggestion) => formulaKey(suggestion.formula));
    const wanted = [
      formulaKey(formula('∀x((TakesYears(x) ∧ Automatable(x)) → ¬Worth(x))')),
      formulaKey(formula('∀x((Automatable(x) ∧ TakesYears(x)) → ¬Worth(x))')),
    ];
    expect(keys.some((key) => wanted.includes(key))).toBe(true);
  });

  it('builds every candidate as a closed sentence', () => {
    const signature = collectSignature([formula('Man(socrates)'), formula('Mortal(socrates)')]);
    const candidates = generateCandidates(signature);
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.every((candidate) => isClosed(candidate))).toBe(true);
    const keys = candidates.map(formulaKey);
    expect(keys).toContain(formulaKey(formula('∃x Mortal(x)')));
    expect(keys).not.toContain(formulaKey(formula('∀x Mortal(x)')));
  });

  it('keeps repairs that only empty a kind out of the suggestions', () => {
    const premises = [
      formula('∀x(Monarchic(x) → Royal(x))'),
      formula('∀x(Royal(x) → Monarchic(x))'),
      formula('∀x(Republican(x) → ¬Monarchic(x))'),
    ];
    const conclusion = formula('∀x∀y((Monarchic(x) ∧ Republican(y)) → TaxesMore(x, y))');
    const verdict = checkArgument(premises, conclusion);
    expect(verdict.status).toBe('invalid');
    if (verdict.status !== 'invalid') return;

    const result = suggestAssumptions(
      premises,
      conclusion,
      verdict.models,
      collectSignature([...premises, conclusion]),
      { maxChecks: 200 },
    );
    expect(result.singles).toHaveLength(0);
    expect(result.pairs).toHaveLength(0);
    expect(result.hollow.length).toBeGreaterThanOrEqual(6);
    expect(
      result.hollow.every(
        (repair) => repair.empties === 'Monarchic' || repair.empties === 'Republican',
      ),
    ).toBe(true);
  });

  it('suggests the criteria of a defined term', () => {
    const definition = formula('∀x(depressed(x) ↔ (sad(x) ∧ ¬interest(x)))');
    const conclusion = formula('depressed(david)');
    const verdict = checkConclusion([definition], conclusion);
    expect(verdict.status).toBe('undetermined');
    if (verdict.positive.status !== 'invalid') return;

    const result = suggestAssumptions(
      [definition],
      conclusion,
      verdict.positive.models,
      collectSignature([definition, conclusion]),
      { maxChecks: 200 },
    );
    const keys = result.singles.map((suggestion) => formulaKey(suggestion.formula));
    expect(keys).toContain(formulaKey(formula('sad(david) ∧ ¬interest(david)')));
  });

  it('does not repeat a criterion that is already a premise', () => {
    const definition = formula('∀x(depressed(x) ↔ (sad(x) ∧ ¬interest(x)))');
    const conclusion = formula('depressed(david)');
    const premises = [definition, formula('¬interest(david)')];
    const verdict = checkConclusion(premises, conclusion);
    if (verdict.positive.status !== 'invalid') throw new Error('expected countermodels');

    const result = suggestAssumptions(
      premises,
      conclusion,
      verdict.positive.models,
      collectSignature([...premises, conclusion]),
      { maxChecks: 200 },
    );
    const keys = result.singles.map((suggestion) => formulaKey(suggestion.formula));
    expect(keys).toContain(formulaKey(formula('sad(david)')));
    expect(keys).not.toContain(formulaKey(formula('sad(david) ∧ ¬interest(david)')));
  });

  it('finds different situations, not one per size', () => {
    const definition = formula('∀x(depressed(x) ↔ (sad(x) ∧ ¬interest(x)))');
    const verdict = checkConclusion([definition], formula('depressed(david)'));
    if (verdict.positive.status !== 'invalid') throw new Error('expected countermodels');
    const values = new Set(
      verdict.positive.models.map((model) => evaluate(formula('sad(david)'), model)),
    );
    expect(values.size).toBeGreaterThan(1);
  });

  it('reports nothing when the argument already follows', () => {
    const premises = [formula('Man(socrates)'), formula('∀x(Man(x) → Mortal(x))')];
    const conclusion = formula('Mortal(socrates)');
    const verdict = checkArgument(premises, conclusion);
    expect(verdict.status).toBe('valid');
    const signature = collectSignature([...premises, conclusion]);
    const result = suggestAssumptions(premises, conclusion, [], signature);
    expect(result.singles).toHaveLength(0);
  });
});

describe('phrase trees', () => {
  const np = (
    quantifier: 'every' | 'some' | 'no',
    variable: string,
    where?: Predicate,
  ): Extract<Term, { kind: 'np' }> => ({ kind: 'np', quantifier, variable, where });
  const atom = (pred: string, objects: Term[] = []): Predicate => ({ kind: 'atom', pred, objects });
  const about = (subject: Term, predicate: Predicate): Sentence => ({
    kind: 'predication',
    subject,
    predicate,
  });
  const name = (symbol: string): Term => ({ kind: 'name', symbol });
  const withKnows = (): Vocabulary => {
    const vocabulary = words();
    vocabulary.words.Knows = {
      symbol: 'Knows',
      arity: 2,
      label: 'knows',
      one: 'knows',
      many: 'knows',
      noun: 'knower',
      nouns: 'knowers',
      passive: 'is known by',
    };
    vocabulary.words.Rich = {
      symbol: 'Rich',
      arity: 1,
      label: 'rich',
      one: 'is rich',
      many: 'are rich',
      noun: 'rich person',
      nouns: 'rich people',
    };
    return vocabulary;
  };

  it('builds a universal from a kind and a predicate', () => {
    const built = sentenceFormula(about(np('every', 'x', atom('Man')), atom('Mortal')), words());
    if ('error' in built) throw new Error(built.error);
    expect(formulaKey(built.formula)).toBe(formulaKey(formula('∀x(Man(x) → Mortal(x))')));
  });

  it('builds a negated predicate as "no"', () => {
    const built = sentenceFormula(about(np('no', 'x', atom('Man')), atom('Mortal')), words());
    if ('error' in built) throw new Error(built.error);
    expect(formulaKey(built.formula)).toBe(formulaKey(formula('∀x(Man(x) → ¬Mortal(x))')));
  });

  it('builds a definition as a biconditional over one kind', () => {
    const built = sentenceFormula(
      { kind: 'definition', defined: 'Man', variable: 'x', body: atom('Mortal') },
      words(),
    );
    if ('error' in built) throw new Error(built.error);
    expect(formulaKey(built.formula)).toBe(formulaKey(formula('∀x(Man(x) ↔ Mortal(x))')));
  });

  it('quantifies an object noun phrase inside the predicate', () => {
    const built = sentenceFormula(
      about(np('every', 'x', atom('Man')), atom('Knows', [np('some', 'y', atom('Rich'))])),
      withKnows(),
    );
    if ('error' in built) throw new Error(built.error);
    expect(formulaKey(built.formula)).toBe(
      formulaKey(formula('∀x(Man(x) → ∃y(Rich(y) ∧ Knows(x, y)))')),
    );
  });

  it('builds a self-relation', () => {
    const built = sentenceFormula(
      about(np('no', 'x'), atom('Knows', [{ kind: 'var', name: 'x' }])),
      withKnows(),
    );
    if ('error' in built) throw new Error(built.error);
    expect(formulaKey(built.formula)).toBe(formulaKey(formula('∀x¬Knows(x, x)')));
  });

  it('puts a passive subject last', () => {
    const built = sentenceFormula(
      about(name('plato'), { kind: 'atom', pred: 'Knows', objects: [name('socrates')], passive: true }),
      withKnows(),
    );
    if ('error' in built) throw new Error(built.error);
    expect(formulaKey(built.formula)).toBe(formulaKey(formula('Knows(socrates, plato)')));
  });

  it('builds a compound predicate about the subject', () => {
    const built = sentenceFormula(
      about(name('socrates'), { kind: 'and', left: atom('Mortal'), right: atom('Greek') }),
      words(),
    );
    if ('error' in built) throw new Error(built.error);
    expect(formulaKey(built.formula)).toBe(
      formulaKey(formula('Mortal(socrates) ∧ Greek(socrates)')),
    );
  });

  it('reads formulas back in the vocabulary words', () => {
    expect(describeSentence(formula('∀x(Man(x) → Mortal(x))'), book(words()))).toBe(
      'Every man is mortal.',
    );
    expect(
      describeSentence(formula('∀x(Man(x) ↔ Mortal(x))'), book(words())),
    ).toBe('A thing is a man exactly when it is mortal.');
  });

  it('reads a compound predicate back in the vocabulary words', () => {
    expect(describeSentence(formula('∀x(Man(x) → (Mortal(x) ∧ Greek(x)))'), book(words()))).toBe(
      'Every man is mortal and a Greek.',
    );
    expect(describeSentence(formula('∃x(Man(x) ∧ (Mortal(x) ∧ Greek(x)))'), book(words()))).toBe(
      'Some man is mortal and a Greek.',
    );
    expect(describeSentence(formula('∀x(Man(x) → ¬(Mortal(x) ∧ Greek(x)))'), book(words()))).toBe(
      'No man is mortal and a Greek.',
    );
    expect(describeSentence(formula('∀x(Man(x) ↔ (Mortal(x) ∧ Greek(x)))'), book(words()))).toBe(
      'A thing is a man exactly when it is mortal and a Greek.',
    );
  });

  it('explains an arity mismatch instead of building', () => {
    const built = sentenceFormula(
      about(name('socrates'), { kind: 'atom', pred: 'Knows', objects: [] }),
      withKnows(),
    );
    expect('error' in built).toBe(true);
  });
});

describe('negation helper', () => {
  it('still evaluates what it claims', () => {
    const verdict = checkArgument([formula('Man(socrates)')], Not(formula('Mortal(socrates)')));
    expect(verdict.status).toBe('invalid');
  });
});
