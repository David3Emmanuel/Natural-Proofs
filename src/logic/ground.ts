import type { Formula, Term } from './ast';
import { EQ } from './ast';

/** A quantifier-free formula over the atoms of one finite situation. */
export type Prop =
  | { t: 'atom'; key: string }
  | { t: 'not'; a: Prop }
  | { t: 'and'; a: Prop; b: Prop }
  | { t: 'or'; a: Prop; b: Prop }
  | { t: 'impl'; a: Prop; b: Prop }
  | { t: 'iff'; a: Prop; b: Prop }
  | { t: 'const'; value: boolean };

export interface AtomInfo {
  pred: string;
  args: string[];
}

export interface GroundResult {
  prop: Prop;
  registry: Map<string, AtomInfo>;
  tooBig: boolean;
}

export interface GroundLimits {
  maxAtoms?: number;
  maxNodes?: number;
}

class TooBig extends Error {}

/**
 * Instantiate quantifiers over the objects of a finite situation.
 * Quantifiers range over `objects`; `env` fixes the denotation of named
 * individuals. Equality is folded away here, because it is decided by the
 * identity of the objects themselves.
 */
export function ground(
  forms: Formula[],
  objects: string[],
  constEnv: Record<string, string>,
  limits: GroundLimits = {},
): GroundResult {
  const maxAtoms = limits.maxAtoms ?? 4000;
  const maxNodes = limits.maxNodes ?? 40000;
  const registry = new Map<string, AtomInfo>();
  let nodes = 0;

  const termValue = (t: Term, env: Record<string, string>): string => {
    if (t.kind === 'const') return constEnv[t.name] ?? t.name;
    if (t.kind === 'var') return env[t.name] ?? t.name;
    throw new TooBig();
  };

  const build = (f: Formula, env: Record<string, string>): Prop => {
    nodes += 1;
    if (nodes > maxNodes || registry.size > maxAtoms) throw new TooBig();
    switch (f.kind) {
      case 'atom': {
        const args = f.args.map((t) => termValue(t, env));
        if (f.pred === EQ) return { t: 'const', value: args[0] === args[1] };
        const key = `${f.pred}(${args.join(',')})`;
        if (!registry.has(key)) {
          if (registry.size >= maxAtoms) throw new TooBig();
          registry.set(key, { pred: f.pred, args });
        }
        return { t: 'atom', key };
      }
      case 'not':
        return { t: 'not', a: build(f.f, env) };
      case 'and':
        return { t: 'and', a: build(f.l, env), b: build(f.r, env) };
      case 'or':
        return { t: 'or', a: build(f.l, env), b: build(f.r, env) };
      case 'impl':
        return { t: 'impl', a: build(f.l, env), b: build(f.r, env) };
      case 'iff':
        return { t: 'iff', a: build(f.l, env), b: build(f.r, env) };
      case 'all': {
        const parts = objects.map((o) => build(f.f, { ...env, [f.v]: o }));
        if (parts.length === 0) return { t: 'const', value: true };
        return parts.reduce((left, right) => ({ t: 'and', a: left, b: right }));
      }
      case 'exists': {
        const parts = objects.map((o) => build(f.f, { ...env, [f.v]: o }));
        if (parts.length === 0) return { t: 'const', value: false };
        return parts.reduce((left, right) => ({ t: 'or', a: left, b: right }));
      }
    }
  };

  try {
    const builtForms = forms.map((f) => build(f, {}));
    const prop: Prop =
      builtForms.length === 0
        ? { t: 'const', value: true }
        : builtForms.reduce((left, right) => ({ t: 'and', a: left, b: right }));
    return { prop, registry, tooBig: false };
  } catch (error) {
    if (error instanceof TooBig) {
      return { prop: { t: 'const', value: false }, registry, tooBig: true };
    }
    throw error;
  }
}

export function conjunction(forms: Formula[]): Formula {
  if (forms.length === 0) throw new Error('cannot conjoin an empty list');
  return forms.reduce((acc, f) => ({ kind: 'and', l: acc, r: f }));
}
