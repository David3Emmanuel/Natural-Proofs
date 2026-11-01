import type { Formula } from './ast';
import { EQ, Not, collectSignature } from './ast';
import { ground } from './ground';
import type { AtomInfo, Prop } from './ground';
import { modelKey } from './model';
import type { Model } from './model';
import { solveProp } from './sat';

export interface SearchOptions {
  /** Largest situation to try, counted in objects. */
  maxObjects?: number;
  maxModels?: number;
  atomBudget?: number;
  satBudget?: number;
}

export interface SearchOutcome {
  models: Model[];
  /** True when every size up to the bound was decided and no model existed. */
  exhausted: boolean;
  sizesTried: number[];
  /** True when some size was skipped because the instantiation was too large. */
  truncated: boolean;
}

const DEFAULT_MAX_OBJECTS = 4;
const DEFAULT_MAX_MODELS = 12;
const MAX_CONSTANT_ASSIGNMENTS = 4096;

/**
 * Search for finite situations that make every formula true.
 *
 * For formulas without equality, named individuals can be taken to be distinct
 * objects without loss of generality, so a size of n objects means n - |names|
 * unnamed ones. With equality present that identification matters, so the
 * denotation of every name is enumerated instead.
 */
export function findSituation(forms: Formula[], opts: SearchOptions = {}): SearchOutcome {
  const maxObjects = opts.maxObjects ?? DEFAULT_MAX_OBJECTS;
  const maxModels = opts.maxModels ?? DEFAULT_MAX_MODELS;
  const atomBudget = opts.atomBudget ?? 3000;
  const satBudget = opts.satBudget ?? 120_000;

  const sig = collectSignature(forms);
  const consts = [...sig.consts].sort();
  const hasEquality = sig.preds.has(EQ);

  const models: Model[] = [];
  const seen = new Set<string>();
  const sizesTried: number[] = [];
  let truncated = false;
  let exhausted = true;

  const record = (
    registry: Map<string, AtomInfo>,
    atoms: Map<string, boolean>,
    objects: string[],
    constEnv: Record<string, string>,
  ): void => {
    const model: Model = { objects, consts: { ...constEnv }, preds: {} };
    for (const [key, info] of registry) {
      if (atoms.get(key) !== true) continue;
      if (!model.preds[info.pred]) model.preds[info.pred] = [];
      model.preds[info.pred].push(info.args);
    }
    const key = modelKey(model);
    if (seen.has(key)) return;
    seen.add(key);
    models.push(model);
  };

  const attempt = (objects: string[], constEnv: Record<string, string>): void => {
    const grounded = ground(forms, objects, constEnv, { maxAtoms: atomBudget });
    if (grounded.tooBig) {
      truncated = true;
      exhausted = false;
      return;
    }

    // Enumerate genuinely different situations of this size: after each model,
    // exclude exactly that assignment so the next solve cannot return it again.
    let prop = grounded.prop;
    while (models.length < maxModels) {
      const outcome = solveProp(prop, satBudget);
      if (outcome.exhausted) {
        exhausted = false;
        return;
      }
      if (!outcome.atoms) return;
      record(grounded.registry, outcome.atoms, objects, constEnv);
      if (grounded.registry.size === 0) return;
      const differ: Prop[] = [];
      for (const key of grounded.registry.keys()) {
        const value = outcome.atoms.get(key) ?? false;
        differ.push(value ? { t: 'not', a: { t: 'atom', key } } : { t: 'atom', key });
      }
      prop = {
        t: 'and',
        a: prop,
        b: differ.reduce((left, right) => ({ t: 'or', a: left, b: right })),
      };
    }
  };

  // Without equality, names can be assumed distinct; with equality, a name's
  // denotation is enumerated, so even a single-object situation can work.
  const start = hasEquality ? 1 : Math.max(1, consts.length);
  for (let size = start; size <= maxObjects && models.length < maxModels; size += 1) {
    sizesTried.push(size);
    if (!hasEquality) {
      const fresh = Array.from({ length: size - consts.length }, (_, i) => `o${i + 1}`);
      const objects = [...consts, ...fresh];
      const constEnv: Record<string, string> = {};
      for (const c of consts) constEnv[c] = c;
      attempt(objects, constEnv);
      continue;
    }

    const objects = Array.from({ length: size }, (_, i) => `o${i + 1}`);
    const total = Math.pow(size, consts.length);
    if (total > MAX_CONSTANT_ASSIGNMENTS) {
      truncated = true;
      exhausted = false;
      continue;
    }
    for (const env of enumerateAssignments(consts, objects)) {
      if (models.length >= maxModels) break;
      attempt(objects, env);
    }
  }

  return { models, exhausted: exhausted && models.length === 0, sizesTried, truncated };
}

/** Situations in which the premises are true and the conclusion is false. */
export function findCountermodels(
  premises: Formula[],
  conclusion: Formula,
  opts: SearchOptions = {},
): SearchOutcome {
  return findSituation([...premises, Not(conclusion)], opts);
}

function enumerateAssignments(consts: string[], objects: string[]): Record<string, string>[] {
  if (consts.length === 0) return [{}];
  const [first, ...rest] = consts;
  const restEnvs = enumerateAssignments(rest, objects);
  const result: Record<string, string>[] = [];
  for (const object of objects) {
    for (const env of restEnvs) result.push({ [first]: object, ...env });
  }
  return result;
}
