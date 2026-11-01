import type { Predicate, Sentence, ShapeId, Term } from '../types';

/** A sentence as saved before version 6: a shape with flat fills. */
export interface LegacyCondition {
  connective: 'and' | 'or';
  clauses: Array<{ symbol: string; negated?: boolean }>;
}

export type LegacyFill = string | LegacySentence | LegacyCondition;

export interface LegacySentence {
  shape: ShapeId;
  patternId?: string;
  template?: string;
  negated?: boolean;
  fills: Record<string, LegacyFill>;
}

function isCondition(fill: LegacyFill | undefined): fill is LegacyCondition {
  return Boolean(
    fill &&
      typeof fill === 'object' &&
      'connective' in fill &&
      Array.isArray((fill as LegacyCondition).clauses),
  );
}

function isSentence(fill: LegacyFill | undefined): fill is LegacySentence {
  return Boolean(fill && typeof fill === 'object' && 'shape' in fill);
}

/** The predicate the old condition builder made: "sad and not interested". */
function conditionPredicate(condition: LegacyCondition): Predicate | null {
  if (condition.clauses.length === 0) return null;
  const atoms = condition.clauses.map((clause) => {
    const atom: Predicate = { kind: 'atom', pred: clause.symbol, objects: [] };
    return clause.negated ? ({ kind: 'not', inner: atom } as Predicate) : atom;
  });
  return atoms.reduce((left, right) => ({ kind: condition.connective, left, right }));
}

/**
 * Convert a sentence saved before version 6 into the tree. Returns null when
 * the old sentence cannot be represented (for example, a v1 document whose
 * compound parts point at other claims by id).
 */
export function convertLegacy(sentence: LegacySentence): Sentence | null {
  let counter = 0;
  const fresh = (): string => {
    const names = ['x', 'y', 'z', 'w', 'v', 'u'];
    const index = counter;
    counter += 1;
    return index < names.length ? names[index] : `x${index + 1}`;
  };

  const text = (fill: LegacyFill | undefined): string | null =>
    typeof fill === 'string' && fill.length > 0 ? fill : null;

  const name = (fill: LegacyFill | undefined): Term | null => {
    const symbol = text(fill);
    return symbol ? { kind: 'name', symbol } : null;
  };

  const word = (fill: LegacyFill | undefined): Predicate | null => {
    if (isCondition(fill)) return conditionPredicate(fill);
    const symbol = text(fill);
    return symbol ? { kind: 'atom', pred: symbol, objects: [] } : null;
  };

  const np = (quantifier: 'every' | 'some' | 'no', where?: Predicate | null): Term => ({
    kind: 'np',
    quantifier,
    variable: fresh(),
    where: where ?? undefined,
  });

  const predication = (subject: Term, predicate: Predicate, wording?: string): Sentence => ({
    kind: 'predication',
    subject,
    predicate,
    wording,
  });

  const notPredicate = (predicate: Predicate): Predicate => ({ kind: 'not', inner: predicate });

  switch (sentence.shape) {
    case 'predication': {
      const subject = name(sentence.fills.C);
      const predicate = word(sentence.fills.A);
      if (!subject || !predicate) return null;
      return predication(subject, sentence.negated ? notPredicate(predicate) : predicate);
    }
    case 'relation': {
      const subject = name(sentence.fills.C);
      const object = name(sentence.fills.D);
      const symbol = text(sentence.fills.R);
      if (!subject || !object || !symbol) return null;
      const predicate: Predicate = { kind: 'atom', pred: symbol, objects: [object] };
      return predication(subject, sentence.negated ? notPredicate(predicate) : predicate);
    }
    case 'identity': {
      const subject = name(sentence.fills.C);
      const object = name(sentence.fills.D);
      if (!subject || !object) return null;
      const predicate: Predicate = { kind: 'atom', pred: '=', objects: [object] };
      return predication(subject, sentence.negated ? notPredicate(predicate) : predicate);
    }
    case 'universal': {
      const where = word(sentence.fills.A);
      const body = word(sentence.fills.B);
      if (!where || !body) return null;
      return predication(np('every', where), body);
    }
    case 'universalNegative': {
      const where = word(sentence.fills.A);
      const body = word(sentence.fills.B);
      if (!where || !body) return null;
      return predication(np('no', where), body);
    }
    case 'existential': {
      const where = word(sentence.fills.A);
      const body = word(sentence.fills.B);
      if (!where || !body) return null;
      return predication(np('some', where), body);
    }
    case 'existentialNegative': {
      const where = word(sentence.fills.A);
      const body = word(sentence.fills.B);
      if (!where || !body) return null;
      return predication(np('some', where), notPredicate(body));
    }
    case 'everything': {
      const body = word(sentence.fills.A);
      if (!body) return null;
      return predication(np('every'), body, 'everything');
    }
    case 'something': {
      const body = word(sentence.fills.A);
      if (!body) return null;
      return predication(np('some'), body, 'something');
    }
    case 'nothing': {
      const body = word(sentence.fills.A);
      if (!body) return null;
      return predication(np('no'), body, 'nothing');
    }
    case 'somethingNot': {
      const body = word(sentence.fills.A);
      if (!body) return null;
      return predication(np('some'), notPredicate(body));
    }
    case 'only': {
      const said = word(sentence.fills.A);
      const limited = word(sentence.fills.B);
      if (!said || !limited) return null;
      return predication(np('every', said), limited, 'only');
    }
    case 'definition': {
      const defined = text(sentence.fills.A);
      const body = word(sentence.fills.B);
      if (!defined || !body) return null;
      return { kind: 'definition', defined, variable: fresh(), body };
    }
    case 'negation': {
      const inner = isSentence(sentence.fills.P) ? convertLegacy(sentence.fills.P) : null;
      return inner ? { kind: 'not', inner } : null;
    }
    case 'conjunction':
    case 'disjunction':
    case 'conditional':
    case 'biconditional': {
      const left = isSentence(sentence.fills.P) ? convertLegacy(sentence.fills.P) : null;
      const right = isSentence(sentence.fills.Q) ? convertLegacy(sentence.fills.Q) : null;
      if (!left || !right) return null;
      const kind =
        sentence.shape === 'conjunction'
          ? 'and'
          : sentence.shape === 'disjunction'
            ? 'or'
            : sentence.shape === 'conditional'
              ? 'impl'
              : 'iff';
      return { kind, left, right };
    }
    default:
      return null;
  }
}
