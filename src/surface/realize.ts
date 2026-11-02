import type { Predicate, Sentence, Term, Vocabulary, Word } from '../types';
import { IDENTITY } from '../logic/phrase';
import { capitalize, negatePhrase, stripFinalPeriod, swapNumber } from './plural';

export class RealizeError extends Error {}

const COPULA = /^(is|are|has|have|does|do|was|were)\b\s*(.*)$/i;

function wordOf(symbol: string, vocabulary: Vocabulary): Word {
  const word = vocabulary.words[symbol];
  if (!word) throw new RealizeError(`The word “${symbol}” isn't in the vocabulary.`);
  return word;
}

function nameOf(symbol: string, vocabulary: Vocabulary): string {
  return vocabulary.constants[symbol]?.name ?? symbol;
}

function singleAtom(predicate: Predicate | undefined): predicate is Extract<Predicate, { kind: 'atom' }> {
  return Boolean(
    predicate &&
      predicate.kind === 'atom' &&
      !predicate.passive &&
      predicate.objects.length === 0 &&
      predicate.pred !== IDENTITY,
  );
}

function formOf(word: Word, number: 'one' | 'many'): string {
  return number === 'many' ? word.many || word.one : word.one;
}

/* ---------- phrases ---------- */

export function predicatePhrase(
  predicate: Predicate,
  vocabulary: Vocabulary,
  number: 'one' | 'many',
  subjectVar?: string,
): string {
  if (predicate.kind === 'not') {
    if (predicate.inner.kind !== 'atom') {
      throw new RealizeError('A compound cannot be denied inside a predicate; deny the whole sentence.');
    }
    return negatePhrase(predicatePhrase(predicate.inner, vocabulary, number, subjectVar), number === 'many');
  }

  if (predicate.kind === 'and' || predicate.kind === 'or') {
    const parts = [predicate.left, predicate.right].map((child) => ({
      phrase: predicatePhrase(child, vocabulary, number, subjectVar),
      simple: child.kind === 'atom',
    }));
    if (parts.every((part) => part.simple)) {
      const matches = parts.map((part) => COPULA.exec(part.phrase));
      if (matches.every((match) => match && match[1].toLowerCase() === matches[0]?.[1].toLowerCase())) {
        const copula = matches[0]![1];
        const complements = matches.map((match) => match![2]);
        const connector = predicate.kind === 'and' ? 'and' : 'or';
        if (predicate.kind === 'and' && complements.length === 2) {
          return `${copula} both ${complements[0]} and ${complements[1]}`;
        }
        return `${copula} ${complements.join(` ${connector} `)}`;
      }
    }
    return parts.map((part) => part.phrase).join(` ${predicate.kind === 'and' ? 'and' : 'or'} `);
  }

  const atom = predicate as Extract<Predicate, { kind: 'atom' }>;
  if (atom.pred === IDENTITY) {
    if (atom.objects.length !== 1 || atom.objects[0].kind !== 'name' || atom.passive) {
      throw new RealizeError('“is the same as” needs one name.');
    }
    return `${number === 'one' ? 'is' : 'are'} ${nameOf(atom.objects[0].symbol, vocabulary)}`;
  }

  const word = wordOf(atom.pred, vocabulary);
  if (word.arity !== 1 + atom.objects.length) {
    throw new RealizeError(`“${word.label}” doesn't take that many things.`);
  }

  const objectTexts = atom.objects.map((object) => objectPhrase(object, vocabulary, subjectVar, number));
  if (atom.passive) {
    if (!word.passive) throw new RealizeError(`“${word.label}” has no passive form yet.`);
    if (objectTexts.length !== 1) throw new RealizeError('Only a two-place word can be passive.');
    const passive = number === 'many' ? swapNumber(word.passive) : word.passive;
    return `${passive} ${objectTexts[0]}`;
  }
  const phrase = formOf(word, number);
  return objectTexts.length === 0 ? phrase : `${phrase} ${objectTexts.join(', ')}`;
}

export function objectPhrase(
  term: Term,
  vocabulary: Vocabulary,
  subjectVar?: string,
  number: 'one' | 'many' = 'one',
): string {
  if (term.kind === 'name') return nameOf(term.symbol, vocabulary);
  if (term.kind === 'var') {
    if (subjectVar && term.name === subjectVar) return number === 'many' ? 'themselves' : 'itself';
    return 'them';
  }
  const { quantifier, where } = term;
  if (!where) {
    return quantifier === 'every' ? 'everyone' : quantifier === 'some' ? 'someone' : 'no one';
  }
  const id = term.wording ?? defaultObjectWording(term);
  const phrase = (restriction: Predicate): string =>
    predicatePhrase(restriction, vocabulary, 'one', term.variable);
  if (id === 'everyone-who') return `everyone who ${phrase(where)}`;
  if (id === 'someone-who') return `someone who ${phrase(where)}`;
  if (id === 'no-one-who') return `no one who ${phrase(where)}`;
  if (!singleAtom(where)) throw new RealizeError('That restriction has no noun form.');
  const word = wordOf(where.pred, vocabulary);
  if (id === 'a-noun' || (id === 'some-noun' && quantifier === 'some')) {
    return `${quantifier === 'some' ? 'a' : 'some'} ${word.noun}`;
  }
  if (id === 'every-noun') return `every ${word.noun}`;
  if (id === 'no-noun') return `no ${word.noun}`;
  throw new RealizeError('That wording cannot say this noun phrase.');
}

interface SubjectPhrase {
  text: string;
  number: 'one' | 'many';
}

export function subjectPhrase(term: Term, vocabulary: Vocabulary): SubjectPhrase {
  if (term.kind === 'name') return { text: nameOf(term.symbol, vocabulary), number: 'one' };
  if (term.kind === 'var') return { text: 'it', number: 'one' };

  const { quantifier, where } = term;
  if (!where) {
    const text = quantifier === 'every' ? 'Everything' : quantifier === 'some' ? 'Something' : 'Nothing';
    return { text, number: 'one' };
  }

  const id = term.wording ?? defaultSubjectWording(term);
  const phrase = (restriction: Predicate): string =>
    predicatePhrase(restriction, vocabulary, 'one', term.variable);
  if (id === 'everyone-who') return { text: `Everyone who ${phrase(where)}`, number: 'one' };
  if (id === 'someone-who') return { text: `Someone who ${phrase(where)}`, number: 'one' };
  if (id === 'no-one-who') return { text: `No one who ${phrase(where)}`, number: 'one' };
  if (!singleAtom(where)) throw new RealizeError('That restriction has no noun form.');
  const word = wordOf(where.pred, vocabulary);
  if (id === 'every-noun') return { text: `Every ${word.noun}`, number: 'one' };
  if (id === 'all-nouns') return { text: `All ${word.nouns}`, number: 'many' };
  if (id === 'some-noun') return { text: `Some ${word.noun}`, number: 'one' };
  if (id === 'no-noun') return { text: `No ${word.noun}`, number: 'one' };
  throw new RealizeError('That wording cannot say this subject.');
}

/* ---------- default wordings ---------- */

export function defaultSubjectWording(term: Extract<Term, { kind: 'np' }>): string {
  if (!term.where) {
    return term.quantifier === 'every' ? 'everything' : term.quantifier === 'some' ? 'something' : 'nothing';
  }
  if (singleAtom(term.where)) {
    return term.quantifier === 'every' ? 'every-noun' : term.quantifier === 'some' ? 'some-noun' : 'no-noun';
  }
  return term.quantifier === 'every' ? 'everyone-who' : term.quantifier === 'some' ? 'someone-who' : 'no-one-who';
}

export function defaultObjectWording(term: Extract<Term, { kind: 'np' }>): string {
  if (!term.where) {
    return term.quantifier === 'every' ? 'everyone' : term.quantifier === 'some' ? 'someone' : 'no-one';
  }
  if (singleAtom(term.where)) {
    return term.quantifier === 'every' ? 'every-noun' : term.quantifier === 'some' ? 'a-noun' : 'no-noun';
  }
  return term.quantifier === 'every' ? 'everyone-who' : term.quantifier === 'some' ? 'someone-who' : 'no-one-who';
}

/* ---------- sentences ---------- */

export function realizeSentence(sentence: Sentence, vocabulary: Vocabulary): string {
  return tidy(renderSentence(sentence, vocabulary));
}

function renderSentence(sentence: Sentence, vocabulary: Vocabulary): string {
  switch (sentence.kind) {
    case 'predication': {
      if (sentence.wording === 'only') {
        const subject = sentence.subject;
        const predicate = sentence.predicate;
        if (subject.kind !== 'np' || !singleAtom(subject.where) || subject.quantifier !== 'every') {
          throw new RealizeError('“Only …” needs a single kind as its subject.');
        }
        if (!singleAtom(predicate)) throw new RealizeError('“Only …” needs a single kind as its predicate.');
        const predicateWord = wordOf(predicate.pred, vocabulary);
        const subjectWord = wordOf(subject.where.pred, vocabulary);
        return `Only ${predicateWord.nouns} ${subjectWord.many}`;
      }
      const subject = subjectPhrase(sentence.subject, vocabulary);
      return `${subject.text} ${predicatePhrase(
        sentence.predicate,
        vocabulary,
        subject.number,
        sentence.subject.kind === 'np' ? sentence.subject.variable : undefined,
      )}`;
    }
    case 'definition': {
      const word = wordOf(sentence.defined, vocabulary);
      if (word.arity !== 1) throw new RealizeError('A definition needs a one-place word.');
      const connector = sentence.wording === 'thing-iff' ? 'if and only if' : 'exactly when';
      return `A thing ${word.one} ${connector} it ${predicatePhrase(
        sentence.body,
        vocabulary,
        'one',
        sentence.variable,
      )}`;
    }
    case 'not':
      return `It is not the case that ${stripFinalPeriod(renderSentence(sentence.inner, vocabulary))}`;
    case 'and': {
      const left = stripFinalPeriod(renderSentence(sentence.left, vocabulary));
      const right = stripFinalPeriod(renderSentence(sentence.right, vocabulary));
      return sentence.wording === 'both' ? `Both ${left} and ${right}` : `${left}, and ${right}`;
    }
    case 'or': {
      const left = stripFinalPeriod(renderSentence(sentence.left, vocabulary));
      const right = stripFinalPeriod(renderSentence(sentence.right, vocabulary));
      return sentence.wording === 'either' ? `Either ${left} or ${right}` : `${left}, or ${right}`;
    }
    case 'impl': {
      const left = stripFinalPeriod(renderSentence(sentence.left, vocabulary));
      const right = stripFinalPeriod(renderSentence(sentence.right, vocabulary));
      return sentence.wording === 'then-if' ? `${right} if ${left}` : `If ${left}, then ${right}`;
    }
    case 'iff': {
      const left = stripFinalPeriod(renderSentence(sentence.left, vocabulary));
      const right = stripFinalPeriod(renderSentence(sentence.right, vocabulary));
      return sentence.wording === 'exactly-when'
        ? `${left} exactly when ${right}`
        : `${left} if and only if ${right}`;
    }
  }
}

function tidy(sentence: string): string {
  let out = sentence.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim();
  out = capitalize(out);
  if (!/[.!?]$/.test(out)) out += '.';
  return out;
}

/* ---------- wording options for the composer and the claim menu ---------- */

function attempt<T extends { wording?: string }>(node: T, id: string, render: (node: T) => string): string | null {
  try {
    return render({ ...node, wording: id });
  } catch {
    return null;
  }
}

export function subjectWordingOptions(
  term: Extract<Term, { kind: 'np' }>,
  vocabulary: Vocabulary,
): Array<{ id: string; text: string }> {
  const ids = term.where
    ? term.quantifier === 'every'
      ? ['every-noun', 'all-nouns', 'everyone-who']
      : term.quantifier === 'some'
        ? ['some-noun', 'someone-who']
        : ['no-noun', 'no-one-who']
    : [term.quantifier === 'every' ? 'everything' : term.quantifier === 'some' ? 'something' : 'nothing'];
  return ids
    .map((id) => {
      try {
        const phrase = subjectPhrase({ ...term, wording: id }, vocabulary);
        return { id, text: phrase.text };
      } catch {
        return null;
      }
    })
    .filter((option): option is { id: string; text: string } => Boolean(option));
}

export function objectWordingOptions(
  term: Extract<Term, { kind: 'np' }>,
  vocabulary: Vocabulary,
): Array<{ id: string; text: string }> {
  const ids = term.where
    ? term.quantifier === 'every'
      ? ['every-noun', 'everyone-who']
      : term.quantifier === 'some'
        ? ['a-noun', 'someone-who']
        : ['no-noun', 'no-one-who']
    : [term.quantifier === 'every' ? 'everyone' : term.quantifier === 'some' ? 'someone' : 'no-one'];
  return ids
    .map((id) => {
      try {
        return { id, text: objectPhrase({ ...term, wording: id }, vocabulary) };
      } catch {
        return null;
      }
    })
    .filter((option): option is { id: string; text: string } => Boolean(option));
}

export function sentenceWordingOptions(sentence: Sentence, vocabulary: Vocabulary): Array<{ id: string; text: string }> {
  const ids: string[] =
    sentence.kind === 'predication'
      ? ['plain', 'only']
      : sentence.kind === 'definition'
        ? ['thing-exactly', 'thing-iff']
        : sentence.kind === 'and'
          ? ['comma-and']
          : sentence.kind === 'or'
            ? ['comma-or']
            : sentence.kind === 'impl'
              ? ['if-then', 'then-if']
              : sentence.kind === 'iff'
                ? ['iff', 'exactly-when']
                : [];
  let base: string;
  try {
    base = realizeSentence(sentence, vocabulary);
  } catch {
    return [];
  }
  const options: Array<{ id: string; text: string }> = [{ id: 'default', text: base }];
  for (const id of ids) {
    const text = attempt(sentence, id, (node) => realizeSentence(node, vocabulary));
    if (text && !options.some((option) => option.text === text)) options.push({ id, text });
  }
  return options;
}
