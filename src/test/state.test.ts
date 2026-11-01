import { beforeEach, describe, expect, it } from 'vitest';
import { arityIssues, duplicateGroups, materialize, newClaim, theoryFormulas } from '../state/argument';
import type { ArgumentDoc, Claim } from '../state/argument';
import { initialState, reducer } from '../state/reducer';
import { loadState, saveState } from '../state/storage';
import { parseFormula } from '../logic/parser';
import { formulaKey } from '../logic/ast';
import type { Formula } from '../logic/ast';

function formula(source: string): Formula {
  const result = parseFormula(source);
  if (!result.formula) throw new Error(source);
  return result.formula;
}

function docOf(premises: Claim[], conclusions: Claim[], definitions: Claim[] = []): ArgumentDoc {
  return { title: 't', definitions, premises, conclusions };
}

function stateOf(doc: ArgumentDoc) {
  return { ...initialState(), doc };
}

beforeEach(() => {
  localStorage.clear();
});

describe('claims', () => {
  it('notices two claims that say the same thing, across both lists', () => {
    const premise = newClaim({ text: 'a', formula: formula('P(socrates)') });
    const conclusion = newClaim({ text: 'b', formula: formula('P(socrates)') });
    const other = newClaim({ text: 'c', formula: formula('Q(socrates)') });
    const groups = duplicateGroups(docOf([premise, other], [conclusion]));
    expect(groups).toHaveLength(1);
    expect(groups[0]).toHaveLength(2);
  });

  it('notices a predicate used with two different numbers of arguments', () => {
    const claims = [
      newClaim({ text: 'a', formula: formula('P(socrates)') }),
      newClaim({ text: 'b', formula: formula('P(socrates, plato)') }),
    ];
    expect(arityIssues(claims)).toHaveLength(1);
  });

  it('refuses to build a sentence before every blank is filled', () => {
    const result = materialize(
      {
        kind: 'predication',
        subject: { kind: 'name', symbol: 'socrates' },
        predicate: { kind: 'atom', pred: '', objects: [] },
      },
      { words: {}, constants: { socrates: { symbol: 'socrates', name: 'Socrates' } } },
    );
    expect('error' in result).toBe(true);
  });
});

describe('the workspace', () => {
  it('adds a premise and a conclusion to their own lists', () => {
    const premise = newClaim({ text: 'p', formula: formula('P(a)') });
    const conclusion = newClaim({ text: 'c', formula: formula('Q(a)') });
    const start = stateOf(docOf([], []));

    const withPremise = reducer(start, { type: 'add-claim', list: 'premises', claim: premise });
    expect(withPremise.doc.premises).toHaveLength(1);
    expect(withPremise.doc.conclusions).toHaveLength(0);

    const withBoth = reducer(withPremise, { type: 'add-claim', list: 'conclusions', claim: conclusion });
    expect(withBoth.doc.premises).toHaveLength(1);
    expect(withBoth.doc.conclusions).toHaveLength(1);
  });

  it('keeps a definition in its own list and in the theory', () => {
    const definition = newClaim({ text: 'd', formula: formula('∀x(Man(x) ↔ Mortal(x))') });
    const premise = newClaim({ text: 'p', formula: formula('Man(socrates)') });
    const doc = docOf([premise], [], [definition]);
    expect(doc.definitions).toHaveLength(1);
    expect(doc.premises).toHaveLength(1);
    expect(theoryFormulas(doc).map(formulaKey)).toEqual([
      formulaKey(definition.formula!),
      formulaKey(premise.formula!),
    ]);
  });

  it('refuses to move a definition into premises or conclusions', () => {
    const definition = newClaim({ text: 'd', formula: formula('∀x(Man(x) ↔ Mortal(x))') });
    const state = stateOf(docOf([], [], [definition]));
    const moved = reducer(state, {
      type: 'transfer-claim',
      from: 'definitions',
      to: 'premises',
      id: definition.id,
    });
    expect(moved.doc.definitions).toHaveLength(1);
    expect(moved.doc.premises).toHaveLength(0);
  });

  it('moves a claim between the lists', () => {
    const premise = newClaim({ text: 'p', formula: formula('P(a)') });
    const state = stateOf(docOf([premise], []));
    const moved = reducer(state, {
      type: 'transfer-claim',
      from: 'premises',
      to: 'conclusions',
      id: premise.id,
    });
    expect(moved.doc.premises).toHaveLength(0);
    expect(moved.doc.conclusions.map((claim) => claim.id)).toEqual([premise.id]);
  });

  it('removes and reorders without touching the other list', () => {
    const a = newClaim({ text: 'a', formula: formula('P(a)') });
    const b = newClaim({ text: 'b', formula: formula('Q(a)') });
    const c = newClaim({ text: 'c', formula: formula('R(a)') });
    const state = stateOf(docOf([a, b], [c]));

    const swapped = reducer(state, { type: 'move-claim', list: 'premises', id: b.id, direction: -1 });
    expect(swapped.doc.premises.map((claim) => claim.id)).toEqual([b.id, a.id]);
    expect(swapped.doc.conclusions).toHaveLength(1);

    const removed = reducer(swapped, { type: 'remove-claim', list: 'premises', id: a.id });
    expect(removed.doc.premises.map((claim) => claim.id)).toEqual([b.id]);
    expect(removed.doc.conclusions).toHaveLength(1);
  });

  it('round-trips through storage', () => {
    const premise = newClaim({
      text: 'Socrates is both mortal and a man.',
      formula: formula('Mortal(socrates) ∧ Man(socrates)'),
      source: 'built',
      sentence: {
        kind: 'predication',
        subject: { kind: 'name', symbol: 'socrates' },
        predicate: {
          kind: 'and',
          left: { kind: 'atom', pred: 'Mortal', objects: [] },
          right: { kind: 'atom', pred: 'Man', objects: [] },
        },
      },
    });
    const conclusion = newClaim({ text: 'c', formula: formula('Q(a)') });
    const definition = newClaim({ text: 'd', formula: formula('∀x(P(x) ↔ Q(x))') });
    const doc = docOf([premise], [conclusion], [definition]);
    saveState({
      doc,
      vocabulary: { words: {}, constants: {} },
      showFormulas: true,
    });
    const loaded = loadState();
    expect(loaded?.doc.premises).toHaveLength(1);
    expect(loaded?.doc.conclusions).toHaveLength(1);
    expect(loaded?.doc.definitions).toHaveLength(1);
    expect(loaded?.doc.premises[0].sentence?.kind).toBe('predication');
    expect(loaded?.doc.premises[0].sentence).toMatchObject({
      predicate: { kind: 'and' },
    });
    expect(loaded?.doc.conclusions[0].text).toBe('c');
    expect(formulaKey(loaded!.doc.conclusions[0].formula!)).toBe(formulaKey(conclusion.formula!));
  });

  it('splits a document saved before the lists were separate', () => {
    localStorage.setItem(
      'natural-proofs:v1',
      JSON.stringify({
        version: 2,
        doc: {
          title: 'old',
          conclusionId: 'c2',
          claims: [
            { id: 'c1', text: 'Premise', formula: formula('P(a)'), source: 'raw', useAsPremise: true },
            { id: 'c2', text: 'Conclusion', formula: formula('Q(a)'), source: 'raw', useAsPremise: true },
            { id: 'c3', text: 'Aside', formula: formula('R(a)'), source: 'raw', useAsPremise: false },
          ],
        },
        vocabulary: { words: {}, constants: {} },
        customPatterns: [],
        showFormulas: true,
      }),
    );
    const loaded = loadState();
    expect(loaded?.doc.definitions).toHaveLength(0);
    expect(loaded?.doc.premises.map((claim) => claim.id)).toEqual(['c1']);
    expect(loaded?.doc.conclusions.map((claim) => claim.id)).toEqual(['c2']);
  });

  it('carries a flattened wording forward from an older document', () => {
    localStorage.setItem(
      'natural-proofs:v1',
      JSON.stringify({
        version: 1,
        doc: {
          title: 'old',
          conclusionId: 'c1',
          claims: [
            {
              id: 'c1',
              text: 'Every man is mortal.',
              formula: formula('∀x(Man(x) → Mortal(x))'),
              source: 'built',
              surface: {
                shape: 'universal',
                patternId: 'u.every',
                template: 'Every {A.noun} {B.one}',
                fills: { A: 'Man', B: 'Mortal' },
              },
            },
          ],
        },
        vocabulary: { words: {}, constants: {} },
        customPatterns: [],
        showFormulas: true,
      }),
    );
    const loaded = loadState();
    expect(loaded?.doc.definitions).toHaveLength(0);
    expect(loaded?.doc.premises).toHaveLength(0);
    expect(loaded?.doc.conclusions[0].sentence).toMatchObject({
      kind: 'predication',
      subject: { kind: 'np', quantifier: 'every' },
      predicate: { kind: 'atom', pred: 'Mortal' },
    });
  });

  it('converts a version 5 sentence into the tree', () => {
    localStorage.setItem(
      'natural-proofs:v1',
      JSON.stringify({
        version: 5,
        doc: {
          title: 'old',
          definitions: [],
          premises: [],
          conclusions: [
            {
              id: 'c1',
              text: 'Every man is mortal.',
              formula: formula('∀x(Man(x) → Mortal(x))'),
              source: 'built',
              sentence: {
                shape: 'universal',
                patternId: 'u.every',
                template: 'Every {A.noun} {B.one}',
                fills: { A: 'Man', B: 'Mortal' },
              },
            },
          ],
        },
        vocabulary: {
          words: {
            Man: { symbol: 'Man', arity: 1, label: 'man', one: 'is a man', many: 'are men', noun: 'man', nouns: 'men' },
            Mortal: { symbol: 'Mortal', arity: 1, label: 'mortal', one: 'is mortal', many: 'are mortal', noun: 'mortal', nouns: 'mortals' },
          },
          constants: {},
        },
        showFormulas: true,
      }),
    );
    const loaded = loadState();
    const sentence = loaded?.doc.conclusions[0].sentence;
    expect(sentence?.kind).toBe('predication');
    if (!sentence) throw new Error('missing sentence');
    const built = materialize(sentence, loaded!.vocabulary);
    if ('error' in built) throw new Error(built.error);
    expect(formulaKey(built.formula)).toBe(formulaKey(formula('∀x(Man(x) → Mortal(x))')));
    expect(built.text).toBe('Every man is mortal.');
  });

  it('survives a corrupted saved document', () => {
    localStorage.setItem('natural-proofs:v1', '{not json');
    expect(loadState()).toBeNull();
  });
});
