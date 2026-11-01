import type { Formula } from './ast';
import { EQ } from './ast';
import type { Model } from './model';
import { denote, holds } from './model';

/** Evaluate a formula in a model. The formula must be closed, or every free
 * variable must appear in `env`. */
export function evaluate(f: Formula, m: Model, env: Record<string, string> = {}): boolean {
  switch (f.kind) {
    case 'atom': {
      const args = f.args.map((t) => denote(t, m, env));
      if (f.pred === EQ) return args[0] === args[1];
      return holds(m, f.pred, args);
    }
    case 'not':
      return !evaluate(f.f, m, env);
    case 'and':
      return evaluate(f.l, m, env) && evaluate(f.r, m, env);
    case 'or':
      return evaluate(f.l, m, env) || evaluate(f.r, m, env);
    case 'impl':
      return !evaluate(f.l, m, env) || evaluate(f.r, m, env);
    case 'iff':
      return evaluate(f.l, m, env) === evaluate(f.r, m, env);
    case 'all':
      return m.objects.every((o) => evaluate(f.f, m, { ...env, [f.v]: o }));
    case 'exists':
      return m.objects.some((o) => evaluate(f.f, m, { ...env, [f.v]: o }));
  }
}

export function evaluateAll(forms: Formula[], m: Model): boolean {
  return forms.every((f) => evaluate(f, m));
}

/** Check a model the way the UI claims it: premises true, conclusion false. */
export function isCountermodel(m: Model, premises: Formula[], conclusion: Formula): boolean {
  return evaluateAll(premises, m) && !evaluate(conclusion, m);
}
