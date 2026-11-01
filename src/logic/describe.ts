import type { Formula, Term } from './ast';
import { EQ } from './ast';
import type { PhraseBook } from '../types';
import { negatePhrase } from '../surface/plural';
import { pretty } from './pretty';
import type { Model } from './model';

function termName(t: Term, book: PhraseBook): string {
  if (t.kind === 'const') return book.thing(t.name);
  if (t.kind === 'var') return 'it';
  return `${t.name}(${t.args.map((a) => termName(a, book)).join(', ')})`;
}

function unarySymbol(f: Formula, variable: string): string | null {
  if (f.kind !== 'atom' || f.args.length !== 1) return null;
  const arg = f.args[0];
  if (arg.kind !== 'var' || arg.name !== variable) return null;
  return f.pred;
}

function atomText(f: Extract<Formula, { kind: 'atom' }>, book: PhraseBook): string {
  if (f.pred === EQ) return `${termName(f.args[0], book)} is ${termName(f.args[1], book)}`;
  const word = book.word(f.pred);
  if (f.args.length === 1) {
    if (!word) return pretty(f);
    return `${termName(f.args[0], book)} ${word.one}`;
  }
  if (f.args.length === 2) {
    if (!word) return pretty(f);
    return `${termName(f.args[0], book)} ${word.one} ${termName(f.args[1], book)}`;
  }
  return pretty(f);
}

function negatedAtomText(f: Extract<Formula, { kind: 'atom' }>, book: PhraseBook): string {
  if (f.pred === EQ) return `${termName(f.args[0], book)} is not ${termName(f.args[1], book)}`;
  const word = book.word(f.pred);
  if (!word) return `it is not the case that ${pretty(f)}`;
  if (f.args.length === 1) return `${termName(f.args[0], book)} ${negatePhrase(word.one, false)}`;
  if (f.args.length === 2) {
    return `${termName(f.args[0], book)} ${negatePhrase(word.one, false)} ${termName(f.args[1], book)}`;
  }
  return `it is not the case that ${pretty(f)}`;
}

function nounOf(symbol: string, book: PhraseBook): string {
  return book.word(symbol)?.noun ?? symbol;
}

function oneOf(symbol: string, book: PhraseBook): string {
  return book.word(symbol)?.one ?? symbol;
}

/**
 * Read a formula aloud in the vocabulary's own words. Formulas that follow one
 * of the common shapes get the natural determiner; anything else falls back to a
 * neutral "for everything, …" phrasing rather than inventing grammar.
 */
export function describeFormula(f: Formula, book: PhraseBook): string {
  switch (f.kind) {
    case 'atom':
      return atomText(f, book);
    case 'not':
      if (f.f.kind === 'atom') return negatedAtomText(f.f, book);
      return `it is not the case that ${describeFormula(f.f, book)}`;
    case 'and':
      return `${describeFormula(f.l, book)} and ${describeFormula(f.r, book)}`;
    case 'or':
      return `${describeFormula(f.l, book)} or ${describeFormula(f.r, book)}`;
    case 'impl':
      return `if ${describeFormula(f.l, book)} then ${describeFormula(f.r, book)}`;
    case 'iff':
      return `${describeFormula(f.l, book)} if and only if ${describeFormula(f.r, book)}`;
    case 'all':
    case 'exists': {
      const variable = f.v;
      const body = f.f;
      if (f.kind === 'all' && body.kind === 'impl') {
        const left = unarySymbol(body.l, variable);
        if (left) {
          if (body.r.kind === 'atom') {
            const right = unarySymbol(body.r, variable);
            if (right) return `Every ${nounOf(left, book)} ${oneOf(right, book)}`;
          }
          if (body.r.kind === 'not' && body.r.f.kind === 'atom') {
            const right = unarySymbol(body.r.f, variable);
            if (right) return `No ${nounOf(left, book)} ${oneOf(right, book)}`;
          }
        }
      }
      if (f.kind === 'exists' && body.kind === 'and') {
        const left = unarySymbol(body.l, variable);
        if (left) {
          if (body.r.kind === 'atom') {
            const right = unarySymbol(body.r, variable);
            if (right) return `Some ${nounOf(left, book)} ${oneOf(right, book)}`;
          }
          if (body.r.kind === 'not' && body.r.f.kind === 'atom') {
            const right = unarySymbol(body.r.f, variable);
            if (right) return `Not every ${nounOf(left, book)} ${oneOf(right, book)}`;
          }
        }
      }
      if (f.kind === 'all' && body.kind === 'iff') {
        const left = unarySymbol(body.l, variable);
        const right = unarySymbol(body.r, variable);
        if (left && right) return `A thing ${oneOf(left, book)} exactly when it ${oneOf(right, book)}`;
      }
      if (f.kind === 'all' && body.kind === 'atom') {
        const symbol = unarySymbol(body, variable);
        if (symbol) return `Everything ${oneOf(symbol, book)}`;
      }
      if (f.kind === 'all' && body.kind === 'not' && body.f.kind === 'atom') {
        const symbol = unarySymbol(body.f, variable);
        if (symbol) return `Nothing ${oneOf(symbol, book)}`;
      }
      if (f.kind === 'exists' && body.kind === 'atom') {
        const symbol = unarySymbol(body, variable);
        if (symbol) return `Something ${oneOf(symbol, book)}`;
      }
      if (f.kind === 'exists' && body.kind === 'not' && body.f.kind === 'atom') {
        const symbol = unarySymbol(body.f, variable);
        if (symbol) return `Something that is not ${nounOf(symbol, book)}`;
      }
      const lead = f.kind === 'all' ? 'for everything' : 'for something';
      return `${lead}, ${describeFormula(body, book)}`;
    }
  }
}

function capitalizeFirst(text: string): string {
  if (!text) return text;
  return text[0].toUpperCase() + text.slice(1);
}

/** A reading with a capital and a full stop, ready to show. */
export function describeSentence(f: Formula, book: PhraseBook): string {
  const text = describeFormula(f, book).trim();
  return `${capitalizeFirst(text)}${/[.!?]$/.test(text) ? '' : '.'}`;
}

/** Sentences describing the true facts of a situation, for the countermodel view. */
export function glossModel(model: Model, book: PhraseBook, limit = 8): string[] {
  const sentences: string[] = [];
  let unnamed = 0;
  const nameOf = (object: string): string => {
    const symbol = Object.keys(model.consts).find((key) => model.consts[key] === object);
    if (symbol) return book.thing(symbol);
    unnamed += 1;
    return unnamed === 1 ? 'one thing' : 'another thing';
  };
  for (const [pred, tuples] of Object.entries(model.preds)) {
    const word = book.word(pred);
    for (const tuple of tuples) {
      if (sentences.length >= limit) return sentences;
      if (!word) {
        sentences.push(capitalizeFirst(`${pred}(${tuple.join(', ')})`));
        continue;
      }
      if (tuple.length === 1) sentences.push(capitalizeFirst(`${nameOf(tuple[0])} ${word.one}`));
      else if (tuple.length === 2) {
        sentences.push(capitalizeFirst(`${nameOf(tuple[0])} ${word.one} ${nameOf(tuple[1])}`));
      }
    }
  }
  return sentences.map((s) => (/[.!?]$/.test(s) ? s : `${s}.`));
}
