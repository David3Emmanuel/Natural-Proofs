import type { RoleId, ShapeId } from '../types';
import { SHAPES } from '../logic/shapes';

export interface PatternOption {
  label: string;
  shape: ShapeId;
  template: string;
  negated?: boolean;
}

export interface Pattern {
  id: string;
  shape: ShapeId;
  template: string;
  /** The sentence is a denial of the shape's positive form. */
  negated?: boolean;
  note?: string;
  /** Two readings of the same wording; the user must choose one. */
  ambiguity?: { prompt: string; options: PatternOption[] };
  seed?: boolean;
}

export const SEED_PATTERNS: Pattern[] = [
  // Particular statements
  { id: 'p.one', shape: 'predication', template: '{C.name} {A.one}', seed: true },
  {
    id: 'p.not',
    shape: 'predication',
    template: '{C.name} {A.notOne}',
    negated: true,
    seed: true,
  },
  { id: 'r.active', shape: 'relation', template: '{C.name} {R.one} {D.name}', seed: true },
  { id: 'r.passive', shape: 'relation', template: '{D.name} {R.passive} {C.name}', seed: true },
  {
    id: 'r.not',
    shape: 'relation',
    template: '{C.name} does not {R.base} {D.name}',
    negated: true,
    seed: true,
  },
  { id: 'i.is', shape: 'identity', template: '{C.name} is {D.name}', seed: true },
  { id: 'i.same', shape: 'identity', template: '{C.name} and {D.name} are the same', seed: true },
  {
    id: 'i.not',
    shape: 'identity',
    template: '{C.name} is not {D.name}',
    negated: true,
    seed: true,
  },

  // General statements
  { id: 'u.every', shape: 'universal', template: 'Every {A.noun} {B.one}', seed: true },
  { id: 'u.all', shape: 'universal', template: 'All {A.nouns} {B.many}', seed: true },
  { id: 'u.bare', shape: 'universal', template: '{A.nouns} {B.many}', seed: true },
  { id: 'u.anyone', shape: 'universal', template: 'Anyone who {A.one} {B.one}', seed: true },
  {
    id: 'u.if',
    shape: 'universal',
    template: 'If something {A.one}, then it {B.one}',
    seed: true,
  },
  { id: 'un.no', shape: 'universalNegative', template: 'No {A.noun} {B.one}', seed: true },
  { id: 'un.none', shape: 'universalNegative', template: 'No {A.nouns} {B.many}', seed: true },
  {
    id: 'un.nothing',
    shape: 'universalNegative',
    template: 'Nothing that {A.one} {B.one}',
    seed: true,
  },
  {
    id: 'un.plain',
    shape: 'universalNegative',
    template: '{A.nouns} {B.notMany}',
    note: 'This wording can be read two ways.',
    ambiguity: {
      prompt: '“Men are not mortal” can mean two different things. Which did you mean?',
      options: [
        { label: 'Not one of them is', shape: 'universalNegative', template: 'No {A.noun} {B.one}' },
        {
          label: 'Not all of them are',
          shape: 'existentialNegative',
          template: 'Not every {A.noun} {B.one}',
        },
      ],
    },
    seed: true,
  },
  { id: 'ex.some', shape: 'existential', template: 'Some {A.noun} {B.one}', seed: true },
  { id: 'ex.somepl', shape: 'existential', template: 'Some {A.nouns} {B.many}', seed: true },
  { id: 'ex.there', shape: 'existential', template: 'There is {A.a} that {B.one}', seed: true },
  {
    id: 'ex.atleast',
    shape: 'existential',
    template: 'At least one {A.noun} {B.one}',
    seed: true,
  },
  {
    id: 'ex.plain',
    shape: 'existential',
    template: '{A.a} {B.one}',
    note: 'This wording can be read two ways.',
    ambiguity: {
      prompt: '“A dog is loyal” can mean two different things. Which did you mean?',
      options: [
        { label: 'Every one of them', shape: 'universal', template: 'Every {A.noun} {B.one}' },
        { label: 'At least one of them', shape: 'existential', template: 'Some {A.noun} {B.one}' },
      ],
    },
    seed: true,
  },
  {
    id: 'en.some',
    shape: 'existentialNegative',
    template: 'Some {A.noun} {B.notOne}',
    seed: true,
  },
  {
    id: 'en.notevery',
    shape: 'existentialNegative',
    template: 'Not every {A.noun} {B.one}',
    seed: true,
  },
  {
    id: 'en.there',
    shape: 'existentialNegative',
    template: 'There is {A.a} that {B.notOne}',
    seed: true,
  },
  { id: 'only.only', shape: 'only', template: 'Only {B.nouns} {A.many}', seed: true },
  { id: 'e.everything', shape: 'everything', template: 'Everything {A.one}', seed: true },
  { id: 'e.allthings', shape: 'everything', template: 'All things {A.many}', seed: true },
  { id: 's.something', shape: 'something', template: 'Something {A.one}', seed: true },
  { id: 's.there', shape: 'something', template: 'There is something that {A.one}', seed: true },
  { id: 'n.nothing', shape: 'nothing', template: 'Nothing {A.one}', seed: true },
  { id: 'n.there', shape: 'nothing', template: 'There is nothing that {A.one}', seed: true },
  { id: 'sn.something', shape: 'somethingNot', template: 'Something {A.notOne}', seed: true },
  {
    id: 'sn.there',
    shape: 'somethingNot',
    template: 'There is something that {A.notOne}',
    seed: true,
  },
  {
    id: 'd.exactly',
    shape: 'definition',
    template: 'A thing {A.one} exactly when it {B.one}',
    seed: true,
  },
  {
    id: 'd.cases',
    shape: 'definition',
    template: 'A thing {A.one} exactly in those cases where it {B.one}',
    seed: true,
  },

  // Combining sentences
  { id: 'c.not', shape: 'negation', template: 'It is not the case that {P.text}', seed: true },
  { id: 'c.and', shape: 'conjunction', template: '{P.text}, and {Q.text}', seed: true },
  { id: 'c.and2', shape: 'conjunction', template: 'Both {P.text} and {Q.text}', seed: true },
  { id: 'c.or', shape: 'disjunction', template: '{P.text}, or {Q.text}', seed: true },
  { id: 'c.or2', shape: 'disjunction', template: 'Either {P.text} or {Q.text}', seed: true },
  { id: 'c.if', shape: 'conditional', template: 'If {P.text}, then {Q.text}', seed: true },
  { id: 'c.if2', shape: 'conditional', template: '{Q.text} if {P.text}', seed: true },
  {
    id: 'c.iff',
    shape: 'biconditional',
    template: '{P.text} if and only if {Q.text}',
    seed: true,
  },
  { id: 'c.iff2', shape: 'biconditional', template: '{P.text} exactly when {Q.text}', seed: true },
];

const TOKEN_PATTERN = /\{([A-Z])\.([a-zA-Z]+)\}/g;

const ALLOWED_TOKENS: Record<string, string[]> = {
  word: ['noun', 'nouns', 'a', 'one', 'many', 'notOne', 'notMany'],
  word2: ['one', 'base', 'passive'],
  constant: ['name'],
  claim: ['text'],
};

export interface TemplateToken {
  role: RoleId;
  form: string;
  raw: string;
  index: number;
}

export function parseTemplate(template: string): TemplateToken[] {
  const tokens: TemplateToken[] = [];
  for (const match of template.matchAll(TOKEN_PATTERN)) {
    tokens.push({ role: match[1] as RoleId, form: match[2], raw: match[0], index: match.index ?? 0 });
  }
  return tokens;
}

/** Everything wrong with a pattern's wording, in plain English. */
export function validatePattern(pattern: Pattern, shapes = SHAPES): string[] {
  const problems: string[] = [];
  const shape = shapes[pattern.shape];
  if (!shape) return [`I don't know the shape “${pattern.shape}”.`];
  if (!pattern.template.trim()) return ['The sentence is empty.'];

  const tokens = parseTemplate(pattern.template);
  if (tokens.length === 0) return ['The sentence has no blank in it, so it cannot say anything about the words chosen.'];

  const roles = new Map(shape.roles.map((r) => [r.id, r]));
  const used = new Set<string>();
  for (const token of tokens) {
    const role = roles.get(token.role);
    if (!role) {
      problems.push(`“${token.raw}” refers to a part this kind of sentence doesn't have.`);
      continue;
    }
    const allowed = ALLOWED_TOKENS[role.kind] ?? [];
    if (!allowed.includes(token.form)) {
      problems.push(`“${token.raw}” isn't a way I know to say that part.`);
      continue;
    }
    used.add(token.role);
  }
  for (const role of shape.roles) {
    if (!used.has(role.id)) {
      problems.push(`The sentence never mentions ${role.prompt}, so choosing it would make no difference.`);
    }
  }
  const known = shape.roles.map((r) => r.id);
  for (const match of pattern.template.matchAll(/\{([^}]*)\}/g)) {
    if (!match[0].match(/^\{[A-Z]\.[a-zA-Z]+\}$/)) {
      problems.push(`“${match[0]}” isn't a blank I can fill. Use something like {A.noun}.`);
    }
  }
  if (known.length === 0) problems.push('This shape has no parts to fill.');
  return problems;
}

export function patternsForShape(patterns: Pattern[], shape: ShapeId): Pattern[] {
  return patterns.filter((p) => p.shape === shape);
}

export function resolveOption(pattern: Pattern, option: PatternOption): Pattern {
  return {
    id: `${pattern.id}:${option.label}`,
    shape: option.shape,
    template: option.template,
    negated: option.negated,
    note: pattern.note,
  };
}

/** Words a template needs from a role, so the composer can check the word fits. */
export function formsUsed(template: string, role: RoleId): string[] {
  return parseTemplate(template)
    .filter((t) => t.role === role)
    .map((t) => t.form);
}
