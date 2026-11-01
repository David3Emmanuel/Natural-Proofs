import type { Formula, Signature, Term } from './ast';
import { EQ, collectSignature } from './ast';

/**
 * A finite model: a non-empty collection of objects, a denotation for every
 * named individual, and an extension (as a list of tuples) for every predicate.
 */
export interface Model {
  objects: string[];
  consts: Record<string, string>;
  preds: Record<string, string[][]>;
}

export function emptyModel(objects: string[]): Model {
  return { objects, consts: {}, preds: {} };
}

export function holds(m: Model, pred: string, args: string[]): boolean {
  const extension = m.preds[pred];
  if (!extension) return false;
  return extension.some((tuple) => tuple.length === args.length && tuple.every((v, i) => v === args[i]));
}

export function addTuple(m: Model, pred: string, args: string[]): void {
  if (!m.preds[pred]) m.preds[pred] = [];
  m.preds[pred].push(args);
}

export function signatureOf(model: Model): Signature {
  const sig: Signature = { preds: new Map(), consts: new Set(Object.keys(model.consts)) };
  for (const [pred, extension] of Object.entries(model.preds)) {
    sig.preds.set(pred, extension[0]?.length ?? 0);
  }
  return sig;
}

/** Objects sorted with named individuals first, then the unnamed remainder. */
export function orderedObjects(m: Model): string[] {
  const named = Object.values(m.consts);
  const unnamed = m.objects.filter((o) => !named.includes(o));
  return [...named, ...unnamed];
}

export function modelKey(m: Model): string {
  const consts = Object.keys(m.consts)
    .sort()
    .map((k) => `${k}=${m.consts[k]}`)
    .join('&');
  const preds = Object.keys(m.preds)
    .sort()
    .map((p) => `${p}:${m.preds[p].map((t) => t.join(',')).join(';')}`)
    .join('|');
  return `${consts}#${preds}`;
}

export function predicatesOf(forms: Formula[]): string[] {
  const sig = collectSignature(forms);
  return [...sig.preds.keys()].filter((p) => p !== EQ);
}

/** Terms in a model: the object a term denotes. */
export function denote(t: Term, m: Model, env: Record<string, string>): string {
  if (t.kind === 'const') return m.consts[t.name] ?? t.name;
  if (t.kind === 'var') return env[t.name] ?? t.name;
  throw new Error('function symbols cannot be evaluated in a model');
}
