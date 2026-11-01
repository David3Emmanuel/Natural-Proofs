import { beforeEach, describe, expect, it } from 'vitest';
import { arityIssues, duplicateGroups, materialize, newClaim } from '../state/argument';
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

beforeEach(() => {
  localStorage.clear();
});

describe('claims', () => {
  it('notices two claims that say the same thing', () => {
    const first = newClaim({ text: 'a', formula: formula('P(socrates)') });
    const second = newClaim({ text: 'b', formula: formula('P(socrates)') });
    const third = newClaim({ text: 'c', formula: formula('Q(socrates)') });
    const groups = duplicateGroups({ title: 'x', claims: [first, second, third], conclusionId: null });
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
        shape: 'universal',
        patternId: 'u.every',
        template: 'Every {A.noun} {B.one}',
        fills: {},
      },
      { words: {}, constants: {} },
    );
    expect('error' in result).toBe(true);
  });
});

describe('the workspace', () => {
  it('adds a claim and makes the first one the conclusion', () => {
    const state = { ...initialState(), doc: { title: 't', claims: [], conclusionId: null } };
    const claim = newClaim({ text: 'hello', formula: formula('P(a)') });
    const next = reducer(state, { type: 'add-claim', claim });
    expect(next.doc.claims).toHaveLength(1);
    expect(next.doc.conclusionId).toBe(claim.id);
  });

  it('keeps a conclusion when the marked claim is removed', () => {
    const a = newClaim({ text: 'a', formula: formula('P(a)') });
    const b = newClaim({ text: 'b', formula: formula('Q(a)') });
    const state = {
      ...initialState(),
      doc: { title: 't', claims: [a, b], conclusionId: b.id },
    };
    const next = reducer(state, { type: 'remove-claim', id: b.id });
    expect(next.doc.claims).toHaveLength(1);
    expect(next.doc.conclusionId).toBe(a.id);
  });

  it('moves a claim up and back', () => {
    const a = newClaim({ text: 'a', formula: formula('P(a)') });
    const b = newClaim({ text: 'b', formula: formula('Q(a)') });
    const state = { ...initialState(), doc: { title: 't', claims: [a, b], conclusionId: b.id } };
    const moved = reducer(state, { type: 'move-claim', id: b.id, direction: -1 });
    expect(moved.doc.claims[0].id).toBe(b.id);
    const back = reducer(moved, { type: 'move-claim', id: b.id, direction: 1 });
    expect(back.doc.claims[1].id).toBe(b.id);
  });

  it('replaces a custom pattern when it is added again, and can remove it', () => {
    const pattern = {
      id: 'custom-1',
      shape: 'universal' as const,
      template: 'Every {A.noun} {B.one}',
      seed: false,
    };
    const added = reducer(initialState(), { type: 'add-pattern', pattern });
    const edited = reducer(added, {
      type: 'add-pattern',
      pattern: { ...pattern, template: 'All {A.nouns} {B.many}' },
    });
    expect(edited.customPatterns).toHaveLength(1);
    expect(edited.customPatterns[0].template).toBe('All {A.nouns} {B.many}');
    const removed = reducer(edited, { type: 'remove-pattern', id: 'custom-1' });
    expect(removed.customPatterns).toHaveLength(0);
  });

  it('round-trips through storage', () => {
    const state = initialState();
    saveState({
      doc: state.doc,
      vocabulary: state.vocabulary,
      customPatterns: [],
      showFormulas: true,
    });
    const loaded = loadState();
    expect(loaded?.doc.claims).toHaveLength(state.doc.claims.length);
    expect(loaded?.doc.claims[0].text).toBe(state.doc.claims[0].text);
    expect(formulaKey(loaded!.doc.claims[0].formula!)).toBe(formulaKey(state.doc.claims[0].formula!));
  });

  it('survives a corrupted saved document', () => {
    localStorage.setItem('natural-proofs:v1', '{not json');
    expect(loadState()).toBeNull();
  });

  it('reads a document saved before sentences became trees', () => {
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
              useAsPremise: true,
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
    expect(loaded?.doc.claims[0].sentence?.shape).toBe('universal');
    expect(loaded?.doc.claims[0].sentence?.fills).toEqual({ A: 'Man', B: 'Mortal' });
    expect(loaded?.doc.claims[0].text).toBe('Every man is mortal.');
  });
});
