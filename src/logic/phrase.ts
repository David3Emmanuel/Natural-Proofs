import type { Predicate, Sentence, Term, Vocabulary } from '../types';
import { All, And, Atom, C, Eq, Exists, Iff, Impl, Not, Or, V } from './ast';
import type { Formula } from './ast';

/** Equality is written as a two-place predicate with this symbol. */
export const IDENTITY = '=';

type Built = { formula: Formula } | { error: string };

function termAst(term: Extract<Term, { kind: 'name' } | { kind: 'var' }>): import('./ast').Term {
  return term.kind === 'name' ? C(term.symbol) : V(term.name);
}

function quantify(
  term: Extract<Term, { kind: 'np' }>,
  where: Formula | null,
  body: (variable: import('./ast').Term) => Built,
): Built {
  const variable = V(term.variable);
  const inner = body(variable);
  if ('error' in inner) return inner;
  if (term.quantifier === 'every') {
    return { formula: All(term.variable, where ? Impl(where, inner.formula) : inner.formula) };
  }
  if (term.quantifier === 'some') {
    return {
      formula: Exists(term.variable, where ? And(where, inner.formula) : inner.formula),
    };
  }
  return {
    formula: All(
      term.variable,
      where ? Impl(where, Not(inner.formula)) : Not(inner.formula),
    ),
  };
}

/** A predicate applied to a subject term; noun phrases quantify over the body. */
export function predicateFormula(
  predicate: Predicate,
  subject: import('./ast').Term,
  vocabulary: Vocabulary,
  bound: Set<string>,
): Built {
  if (predicate.kind === 'not') {
    const inner = predicateFormula(predicate.inner, subject, vocabulary, bound);
    return 'error' in inner ? inner : { formula: Not(inner.formula) };
  }
  if (predicate.kind === 'and' || predicate.kind === 'or') {
    const left = predicateFormula(predicate.left, subject, vocabulary, bound);
    if ('error' in left) return left;
    const right = predicateFormula(predicate.right, subject, vocabulary, bound);
    if ('error' in right) return right;
    return { formula: predicate.kind === 'and' ? And(left.formula, right.formula) : Or(left.formula, right.formula) };
  }

  const atom = predicate as Extract<Predicate, { kind: 'atom' }>;
  const { pred, objects, passive } = atom;
  if (!pred) return { error: 'Choose a word.' };
  if (pred === IDENTITY) {
    if (objects.length !== 1 || objects[0].kind !== 'name' || passive) {
      return { error: '“is the same as” needs one name.' };
    }
    return { formula: Eq(subject, C(objects[0].symbol)) };
  }

  const word = vocabulary.words[pred];
  if (!word) return { error: `The word “${pred}” isn't in the vocabulary.` };
  if (word.arity !== 1 + objects.length) {
    return {
      error: `“${word.label}” takes ${word.arity === 1 ? 'no' : 'one'} other thing${
        word.arity === 1 ? '' : 's'
      }.`,
    };
  }

  // Build the atom with the right argument order, then wrap any noun-phrase
  // objects around it, first object outermost.
  const wrap = (index: number, args: import('./ast').Term[]): Built => {
    if (index >= objects.length) {
      const ordered = passive ? [...args.slice(1), args[0]] : args;
      return { formula: Atom(pred, ordered) };
    }
    const object = objects[index];
    if (object.kind === 'np') {
      if (bound.has(object.variable)) {
        return { error: 'That noun phrase reuses a name already in scope.' };
      }
      const nextBound = new Set(bound);
      nextBound.add(object.variable);
      const inner = wrap(index + 1, [...args, V(object.variable)]);
      if ('error' in inner) return inner;
      const where = object.where
        ? predicateFormula(object.where, V(object.variable), vocabulary, nextBound)
        : null;
      if (where && 'error' in where) return where;
      return quantify(object, where ? where.formula : null, () => inner);
    }
    if (object.kind === 'var' && !bound.has(object.name)) {
      return { error: 'That variable is not introduced by a quantifier here.' };
    }
    return wrap(index + 1, [...args, termAst(object)]);
  };

  return wrap(0, [subject]);
}

/** The formula of a sentence, or a plain reason it cannot be built. */
export function sentenceFormula(sentence: Sentence, vocabulary: Vocabulary, bound = new Set<string>()): Built {
  switch (sentence.kind) {
    case 'not': {
      const inner = sentenceFormula(sentence.inner, vocabulary, bound);
      return 'error' in inner ? inner : { formula: Not(inner.formula) };
    }
    case 'and':
    case 'or':
    case 'impl':
    case 'iff': {
      const left = sentenceFormula(sentence.left, vocabulary, bound);
      if ('error' in left) return left;
      const right = sentenceFormula(sentence.right, vocabulary, bound);
      if ('error' in right) return right;
      const combine = sentence.kind === 'and' ? And : sentence.kind === 'or' ? Or : sentence.kind === 'impl' ? Impl : Iff;
      return { formula: combine(left.formula, right.formula) };
    }
    case 'definition': {
      if (!sentence.defined) return { error: 'Choose a word to define.' };
      if (bound.has(sentence.variable)) {
        return { error: 'The definition variable is already in scope.' };
      }
      const next = new Set(bound);
      next.add(sentence.variable);
      const word = vocabulary.words[sentence.defined];
      if (!word || word.arity !== 1) {
        return { error: 'A definition needs a one-place word to define.' };
      }
      const body = predicateFormula(sentence.body, V(sentence.variable), vocabulary, next);
      if ('error' in body) return body;
      const kind = Atom(sentence.defined, [V(sentence.variable)]);
      return { formula: All(sentence.variable, Iff(kind, body.formula)) };
    }
    case 'predication': {
      const { subject, predicate } = sentence;
      if (subject.kind === 'np') {
        if (bound.has(subject.variable)) {
          return { error: 'That noun phrase reuses a name already in scope.' };
        }
        const next = new Set(bound);
        next.add(subject.variable);
        const where = subject.where
          ? predicateFormula(subject.where, V(subject.variable), vocabulary, next)
          : null;
        if (where && 'error' in where) return where;
        return quantify(subject, where ? where.formula : null, (variable) =>
          predicateFormula(predicate, variable, vocabulary, next),
        );
      }
      if (subject.kind === 'var' && !bound.has(subject.name)) {
        return { error: 'That variable is not introduced by a quantifier here.' };
      }
      return predicateFormula(predicate, termAst(subject), vocabulary, bound);
    }
  }
}
