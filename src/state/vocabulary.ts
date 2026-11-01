import type { NamedThing, Vocabulary, Word } from '../types';
import type { Formula } from '../logic/ast';
import { pretty } from '../logic/pretty';
import { pluralize, swapNumber } from '../surface/plural';

/** Derive the other forms from the phrase used about one thing.
 *
 * A copular phrase names its own noun ("is a man" → "man"), but a verb phrase
 * does not ("holds a backstage pass" has no noun in it). In that case the word's
 * own label is the noun — people name a word "backstage pass holder" and say it
 * as "holds a backstage pass". Falling back to the label keeps the derived
 * readings grammatical. */
export function deriveForms(one: string, fallbackNoun?: string): { many: string; noun: string; nouns: string } {
  const trimmed = one.trim();
  const match = /^(is|are|has|have|does|do|was|were)\s+(?:(?:a|an|the)\s+)?(.+)$/i.exec(trimmed);
  const noun = match ? match[2].trim() : (fallbackNoun?.trim() || `thing that ${trimmed}`);
  return { many: swapNumber(trimmed), noun, nouns: pluralize(noun) };
}

export function createWord(symbol: string, label: string, arity: 1 | 2): Word {
  if (arity === 2) {
    return {
      symbol,
      arity,
      label,
      one: label,
      many: label,
      noun: label,
      nouns: label,
    };
  }
  const one = `is ${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label}`;
  const forms = deriveForms(one, label);
  return { symbol, arity, label, one, ...forms };
}

export function withPhrasing(word: Word, one: string): Word {
  const forms = deriveForms(one, word.label);
  return { ...word, one, ...forms };
}

export function slugify(label: string, fallback = 'property'): string {
  const cleaned = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+(.)/g, (_, c: string) => c.toUpperCase())
    .replace(/^[0-9]+/, '');
  return cleaned || fallback;
}

export function uniqueSymbol(vocabulary: Vocabulary, preferred: string): string {
  let candidate = preferred;
  let n = 2;
  while (vocabulary.words[candidate] || vocabulary.constants[candidate]) {
    candidate = `${preferred}${n}`;
    n += 1;
  }
  return candidate;
}

export function emptyVocabulary(): Vocabulary {
  return { words: {}, constants: {} };
}

export function addWord(vocabulary: Vocabulary, word: Word): Vocabulary {
  return { ...vocabulary, words: { ...vocabulary.words, [word.symbol]: word } };
}

export function addThing(vocabulary: Vocabulary, thing: NamedThing): Vocabulary {
  return { ...vocabulary, constants: { ...vocabulary.constants, [thing.symbol]: thing } };
}

export function removeWord(vocabulary: Vocabulary, symbol: string): Vocabulary {
  const words = { ...vocabulary.words };
  delete words[symbol];
  return { ...vocabulary, words };
}

export function removeThing(vocabulary: Vocabulary, symbol: string): Vocabulary {
  const constants = { ...vocabulary.constants };
  delete constants[symbol];
  return { ...vocabulary, constants };
}

export function wordList(vocabulary: Vocabulary): Word[] {
  return Object.values(vocabulary.words).sort((a, b) => a.label.localeCompare(b.label));
}

export function thingList(vocabulary: Vocabulary): NamedThing[] {
  return Object.values(vocabulary.constants).sort((a, b) => a.name.localeCompare(b.name));
}

export function phraseBook(vocabulary: Vocabulary) {
  return {
    word: (symbol: string): Word | undefined => vocabulary.words[symbol],
    thing: (symbol: string): string => vocabulary.constants[symbol]?.name ?? symbol,
  };
}

/**
 * The formula written with the user's own words rather than the internal
 * predicate names. Renaming a word changes how it is said everywhere, including
 * inside the formula, so the formula never reads as a leftover from an example.
 */
export function formulaText(formula: Formula, vocabulary: Vocabulary): string {
  return pretty(formula, {
    label: (predicate) => vocabulary.words[predicate]?.label ?? predicate,
    name: (constant) => vocabulary.constants[constant]?.name ?? constant,
  });
}
