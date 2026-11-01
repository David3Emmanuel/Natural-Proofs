import type { RoleId, RoleKind, RoleSpec, ShapeId, Fills } from '../types';
import { All, And, Atom, C, Eq, Exists, Iff, Impl, Not, Or, V, substitute } from './ast';
import type { Formula, Term } from './ast';

export interface ShapeSpec {
  id: ShapeId;
  /** Plain-language name, used when the user is choosing what to say. */
  label: string;
  group: 'particular' | 'general' | 'combine';
  roles: RoleSpec[];
  /** False when the wording cannot carry a compound predicate (denied forms). */
  conditions?: boolean;
  build(fills: ResolvedFills): Formula;
}

/** Fills after the composer has turned symbols into terms and formulas. */
export interface ResolvedFills {
  constants: Record<string, Term>;
  words: Record<string, WordRef>;
  /** A predicate formula over the bound variable, when the slot holds a condition. */
  conditions?: Record<string, Formula>;
  formulas: Record<string, Formula>;
}

export interface WordRef {
  symbol: string;
}

const X = V('x');

function unary(symbol: string, arg: Term): Formula {
  return Atom(symbol, [arg]);
}

/** A predicate role: either a condition over the subject, or a single word. */
function applied(f: ResolvedFills, role: string, arg: Term): Formula {
  const condition = f.conditions?.[role];
  if (condition) return substitute(condition, 'x', arg);
  return unary(f.words[role].symbol, arg);
}

function role(id: RoleId, kind: RoleKind, prompt: string, form?: 'kind' | 'predicate'): RoleSpec {
  return { id, kind, prompt, form };
}

export const SHAPES: Record<ShapeId, ShapeSpec> = {
  predication: {
    id: 'predication',
    label: 'One thing is a certain way',
    group: 'particular',
    roles: [role('C', 'constant', 'the thing'), role('A', 'word', 'how it is', 'predicate')],
    build: (f) => applied(f, 'A', f.constants.C),
  },
  relation: {
    id: 'relation',
    label: 'Two things are related',
    group: 'particular',
    roles: [
      role('C', 'constant', 'the first thing'),
      role('R', 'word2', 'how they are related'),
      role('D', 'constant', 'the second thing'),
    ],
    build: (f) => Atom(f.words.R.symbol, [f.constants.C, f.constants.D]),
  },
  identity: {
    id: 'identity',
    label: 'Two names are the same thing',
    group: 'particular',
    roles: [role('C', 'constant', 'the first name'), role('D', 'constant', 'the second name')],
    build: (f) => Eq(f.constants.C, f.constants.D),
  },
  universal: {
    id: 'universal',
    label: 'All of one kind are the other kind',
    group: 'general',
    roles: [
      role('A', 'word', 'the kind', 'kind'),
      role('B', 'word', 'how they are', 'predicate'),
    ],
    build: (f) => All('x', Impl(unary(f.words.A.symbol, X), applied(f, 'B', X))),
  },
  universalNegative: {
    id: 'universalNegative',
    label: 'None of one kind are the other kind',
    group: 'general',
    roles: [
      role('A', 'word', 'the kind', 'kind'),
      role('B', 'word', 'how they are not', 'predicate'),
    ],
    build: (f) => All('x', Impl(unary(f.words.A.symbol, X), Not(applied(f, 'B', X)))),
  },
  existential: {
    id: 'existential',
    label: 'At least one of a kind is the other kind',
    group: 'general',
    roles: [
      role('A', 'word', 'the kind', 'kind'),
      role('B', 'word', 'how it is', 'predicate'),
    ],
    build: (f) => Exists('x', And(unary(f.words.A.symbol, X), applied(f, 'B', X))),
  },
  existentialNegative: {
    id: 'existentialNegative',
    label: 'At least one of a kind is not the other kind',
    group: 'general',
    roles: [
      role('A', 'word', 'the kind', 'kind'),
      role('B', 'word', 'how it is not', 'predicate'),
    ],
    build: (f) => Exists('x', And(unary(f.words.A.symbol, X), Not(applied(f, 'B', X)))),
  },
  everything: {
    id: 'everything',
    label: 'Everything is a certain way',
    group: 'general',
    roles: [role('A', 'word', 'how everything is', 'predicate')],
    build: (f) => All('x', applied(f, 'A', X)),
  },
  something: {
    id: 'something',
    label: 'Something is a certain way',
    group: 'general',
    roles: [role('A', 'word', 'how something is', 'predicate')],
    build: (f) => Exists('x', applied(f, 'A', X)),
  },
  nothing: {
    id: 'nothing',
    label: 'Nothing is a certain way',
    group: 'general',
    roles: [role('A', 'word', 'how nothing is', 'predicate')],
    build: (f) => All('x', Not(applied(f, 'A', X))),
  },
  somethingNot: {
    id: 'somethingNot',
    label: 'Something is not a certain way',
    group: 'general',
    roles: [role('A', 'word', 'how it is not', 'predicate')],
    // Denying a compound is said by denying the whole claim, not here.
    conditions: false,
    build: (f) => Exists('x', Not(applied(f, 'A', X))),
  },
  only: {
    id: 'only',
    label: 'Only one kind is the other kind',
    group: 'general',
    // "Only B are A" means every A is a B.
    roles: [
      role('A', 'word', 'the kind that is said to be', 'predicate'),
      role('B', 'word', 'the kind it is limited to', 'kind'),
    ],
    build: (f) => All('x', Impl(applied(f, 'A', X), unary(f.words.B.symbol, X))),
  },
  definition: {
    id: 'definition',
    label: 'One kind is exactly the other kind',
    group: 'general',
    // A definition: the two kinds are true of exactly the same things.
    roles: [
      role('A', 'word', 'the kind being defined', 'predicate'),
      role('B', 'word', 'what defines it', 'predicate'),
    ],
    build: (f) => All('x', Iff(applied(f, 'A', X), applied(f, 'B', X))),
  },
  negation: {
    id: 'negation',
    label: 'It is not the case that …',
    group: 'combine',
    roles: [role('P', 'claim', 'the sentence being denied')],
    build: (f) => Not(f.formulas.P),
  },
  conjunction: {
    id: 'conjunction',
    label: 'Both of two sentences',
    group: 'combine',
    roles: [role('P', 'claim', 'the first sentence'), role('Q', 'claim', 'the second sentence')],
    build: (f) => And(f.formulas.P, f.formulas.Q),
  },
  disjunction: {
    id: 'disjunction',
    label: 'Either of two sentences',
    group: 'combine',
    roles: [role('P', 'claim', 'the first sentence'), role('Q', 'claim', 'the second sentence')],
    build: (f) => Or(f.formulas.P, f.formulas.Q),
  },
  conditional: {
    id: 'conditional',
    label: 'If one sentence then another',
    group: 'combine',
    roles: [role('P', 'claim', 'the if-sentence'), role('Q', 'claim', 'the then-sentence')],
    build: (f) => Impl(f.formulas.P, f.formulas.Q),
  },
  biconditional: {
    id: 'biconditional',
    label: 'One sentence exactly when another',
    group: 'combine',
    roles: [role('P', 'claim', 'the first sentence'), role('Q', 'claim', 'the second sentence')],
    build: (f) => Iff(f.formulas.P, f.formulas.Q),
  },
};

// The `only` group field was left off the object above; give it its group here
// so the composer can list it with the general statements.

export function shapeFor(id: ShapeId): ShapeSpec {
  return SHAPES[id];
}

export function roleSpecs(shape: ShapeId): RoleSpec[] {
  return SHAPES[shape].roles;
}

export function buildFormula(shape: ShapeId, fills: ResolvedFills): Formula {
  return SHAPES[shape].build(fills);
}

/** A small helper used by tests and examples: build a formula from names. */
export function fillsFrom(parts: {
  words?: Record<string, string>;
  constants?: Record<string, string>;
  conditions?: Record<string, Formula>;
  formulas?: Record<string, Formula>;
}): ResolvedFills {
  const constants: Record<string, Term> = {};
  for (const [roleId, name] of Object.entries(parts.constants ?? {})) constants[roleId] = C(name);
  const words: Record<string, WordRef> = {};
  for (const [roleId, symbol] of Object.entries(parts.words ?? {})) words[roleId] = { symbol };
  return { constants, words, conditions: parts.conditions, formulas: parts.formulas ?? {} };
}

export function fillsAreComplete(shape: ShapeId, fills: Fills): boolean {
  return SHAPES[shape].roles.every((r) => Boolean(fills[r.id]));
}
