import type { Condition, Sentence, SentenceFill, Vocabulary, Word } from '../types';
import { isCondition } from '../types';
import { SHAPES } from '../logic/shapes';
import type { Pattern } from './patterns';
import { parseTemplate } from './patterns';
import { baseVerb, capitalize, negatePhrase, stripFinalPeriod, withArticle } from './plural';

export class RealizeError extends Error {}

const COPULA = /^(is|are|has|have|does|do|was|were)\b\s*(.*)$/i;

/**
 * A condition as a predicate phrase: "is both mortal and Greek", "is depressed
 * and has interest", "is not mortal and is Greek". The copula is shared only
 * when every clause is positive and starts with the same one.
 */
export function realizeCondition(
  condition: Condition,
  vocabulary: Vocabulary,
  form: 'one' | 'many',
): string {
  const phrases = condition.clauses.map((clause) => {
    const word = vocabulary.words[clause.symbol];
    if (!word) throw new RealizeError(`The word “${clause.symbol}” isn't in the vocabulary.`);
    const base = form === 'many' ? word.many || word.one : word.one;
    return clause.negated ? negatePhrase(base, form === 'many') : base;
  });
  const matches = phrases.map((phrase) => COPULA.exec(phrase));
  const shared =
    condition.clauses.every((clause) => !clause.negated) &&
    matches.every((match) => match && match[1].toLowerCase() === matches[0]?.[1].toLowerCase());
  if (shared) {
    const copula = matches[0]![1];
    const complements = matches.map((match) => match![2]);
    if (condition.connective === 'and' && complements.length === 2) {
      return `${copula} both ${complements[0]} and ${complements[1]}`;
    }
    return `${copula} ${complements.join(` ${condition.connective} `)}`;
  }
  return phrases.join(` ${condition.connective} `);
}

function formOf(word: Word, form: string): string {
  switch (form) {
    case 'noun':
      return word.noun || word.label;
    case 'nouns':
      return word.nouns || word.noun || word.label;
    case 'a':
      return withArticle(word.noun || word.label);
    case 'one':
      return word.one;
    case 'many':
      return word.many || word.one;
    case 'notOne':
      return negatePhrase(word.one, false);
    case 'notMany':
      return negatePhrase(word.many || word.one, true);
    case 'base':
      return baseVerb(word.one);
    case 'passive':
      if (!word.passive) throw new RealizeError(`“${word.label}” has no way of being said in the passive.`);
      return word.passive;
    default:
      throw new RealizeError(`I don't know how to say “${form}” for “${word.label}”.`);
  }
}

/** Render a sentence tree, recursively, in the vocabulary's own words. */
export function realizeSentence(sentence: Sentence, vocabulary: Vocabulary): string {
  const shape = SHAPES[sentence.shape];
  if (!shape) throw new RealizeError(`I don't know the shape “${sentence.shape}”.`);
  const roles = new Map(shape.roles.map((role) => [role.id, role]));

  const tokens = parseTemplate(sentence.template);
  let out = '';
  let cursor = 0;
  for (const token of tokens) {
    out += sentence.template.slice(cursor, token.index);
    cursor = token.index + token.raw.length;

    const role = roles.get(token.role);
    if (!role) throw new RealizeError(`“${token.raw}” refers to a part this sentence doesn't have.`);
    const value = sentence.fills[token.role];
    if (value === undefined) throw new RealizeError(`Nothing has been chosen for ${role.prompt}.`);

    if (typeof value === 'string') {
      if (role.kind === 'constant') {
        out += vocabulary.constants[value]?.name ?? value;
      } else {
        const word = vocabulary.words[value];
        if (!word) throw new RealizeError(`The word “${value}” isn't in the vocabulary.`);
        out += formOf(word, token.form);
      }
    } else if (isCondition(value)) {
      if (token.form === 'notOne' || token.form === 'notMany') {
        throw new RealizeError(
          'This wording denies the whole predicate; say “It is not the case that …” instead.',
        );
      }
      if (token.form !== 'one' && token.form !== 'many') {
        throw new RealizeError(`A compound can't be said in the “${token.form}” form here.`);
      }
      out += realizeCondition(value, vocabulary, token.form);
    } else {
      out += stripFinalPeriod(realizeSentence(value, vocabulary));
    }
  }
  out += sentence.template.slice(cursor);
  return tidy(out);
}

function tidy(sentence: string): string {
  let out = sentence.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim();
  out = capitalize(out);
  if (!/[.!?]$/.test(out)) out += '.';
  return out;
}

/** Which forms a pattern needs, per role, so the composer can name what is missing. */
export function missingForms(
  pattern: Pattern,
  fills: Record<string, SentenceFill>,
  vocabulary: Vocabulary,
): string[] {
  const shape = SHAPES[pattern.shape];
  if (!shape) return [`I don't know the shape “${pattern.shape}”.`];
  const roles = new Map(shape.roles.map((role) => [role.id, role]));
  const problems: string[] = [];
  for (const token of parseTemplate(pattern.template)) {
    const role = roles.get(token.role);
    if (!role) continue;
    const fill = fills[token.role];
    if (fill === undefined) {
      problems.push(`Choose ${role.prompt}.`);
      continue;
    }
    if (isCondition(fill)) {
      if (role.kind !== 'word' || role.form !== 'predicate') {
        problems.push(`A compound can't be used for ${role.prompt}.`);
        continue;
      }
      if (token.form === 'notOne' || token.form === 'notMany') {
        problems.push('This wording denies the predicate; say “It is not the case that …” instead.');
        continue;
      }
      for (const clause of fill.clauses) {
        if (!vocabulary.words[clause.symbol]) {
          problems.push('One of the words in this compound is missing from the vocabulary.');
        }
      }
      continue;
    }
    if (typeof fill !== 'string') continue;
    if (role.kind === 'word' || role.kind === 'word2') {
      const word = vocabulary.words[fill];
      if (!word) {
        problems.push(`The word for ${role.prompt} is missing from the vocabulary.`);
        continue;
      }
      if (token.form === 'passive' && !word.passive) {
        problems.push(`“${word.label}” has no passive form yet. Add one in the vocabulary.`);
      }
    }
  }
  return [...new Set(problems)];
}

/** The wordings that can actually say this sentence's fills. */
export function wordingsFor(
  sentence: Sentence,
  patterns: Pattern[],
  vocabulary: Vocabulary,
): Pattern[] {
  return patterns.filter((pattern) => missingForms(pattern, sentence.fills, vocabulary).length === 0);
}
