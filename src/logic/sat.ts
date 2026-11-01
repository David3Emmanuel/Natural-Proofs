import type { Prop } from './ground';

export interface SatOutcome {
  /** Truth values of the atoms, when the formula is satisfiable. */
  atoms: Map<string, boolean> | null;
  decisions: number;
  /** True when the budget ran out before a verdict was reached. */
  exhausted: boolean;
}

/**
 * Decide a ground formula by Tseitin encoding to CNF and a small DPLL search.
 * The formulas here come from finite situations, so they are small and the
 * search is cheap; the budget exists only to bound pathological inputs.
 */
export function solveProp(prop: Prop, budget = 200_000): SatOutcome {
  const atomVars = new Map<string, number>();
  const clauses: number[][] = [];
  let nextVar = 1;
  const fresh = (): number => nextVar++;
  const TRUE = fresh();
  clauses.push([TRUE]);

  const lit = (p: Prop): number => {
    switch (p.t) {
      case 'atom': {
        let v = atomVars.get(p.key);
        if (v === undefined) {
          v = fresh();
          atomVars.set(p.key, v);
        }
        return v;
      }
      case 'const':
        return p.value ? TRUE : -TRUE;
      case 'not':
        return -lit(p.a);
      case 'and': {
        const v = fresh();
        const a = lit(p.a);
        const b = lit(p.b);
        clauses.push([-v, a], [-v, b], [v, -a, -b]);
        return v;
      }
      case 'or': {
        const v = fresh();
        const a = lit(p.a);
        const b = lit(p.b);
        clauses.push([v, -a], [v, -b], [-v, a, b]);
        return v;
      }
      case 'impl': {
        // v ↔ (a → b): (¬v ∨ ¬a ∨ b) ∧ (v ∨ a) ∧ (v ∨ ¬b)
        const v = fresh();
        const a = lit(p.a);
        const b = lit(p.b);
        clauses.push([-v, -a, b], [v, a], [v, -b]);
        return v;
      }
      case 'iff': {
        const v = fresh();
        const a = lit(p.a);
        const b = lit(p.b);
        clauses.push([-v, -a, b], [-v, a, -b], [v, a, b], [v, -a, -b]);
        return v;
      }
    }
  };

  clauses.push([lit(prop)]);

  const nVars = nextVar - 1;
  const assign = new Int8Array(nVars + 1).fill(-1);
  const trail: number[] = [];
  let decisions = 0;
  let exhausted = false;

  const assignLit = (l: number): boolean => {
    const v = Math.abs(l);
    const value = l > 0 ? 1 : 0;
    if (assign[v] !== -1) return assign[v] === value;
    assign[v] = value;
    trail.push(v);
    return true;
  };

  const propagate = (): boolean => {
    let changed = true;
    while (changed) {
      changed = false;
      for (const clause of clauses) {
        let satisfied = false;
        let unassigned = 0;
        let unassignedLit = 0;
        for (const l of clause) {
          const value = assign[Math.abs(l)];
          if (value === -1) {
            unassigned += 1;
            unassignedLit = l;
          } else if ((l > 0 && value === 1) || (l < 0 && value === 0)) {
            satisfied = true;
            break;
          }
        }
        if (satisfied) continue;
        if (unassigned === 0) return false;
        if (unassigned === 1) {
          if (!assignLit(unassignedLit)) return false;
          changed = true;
        }
      }
    }
    return true;
  };

  const search = (): boolean => {
    if (!propagate()) return false;
    let branch = 0;
    for (let v = 1; v <= nVars; v += 1) {
      if (assign[v] === -1) {
        branch = v;
        break;
      }
    }
    if (branch === 0) return true;
    decisions += 1;
    if (decisions > budget) {
      exhausted = true;
      return false;
    }
    for (const value of [1, 0]) {
      const mark = trail.length;
      assign[branch] = value;
      trail.push(branch);
      if (search()) return true;
      for (let i = trail.length - 1; i >= mark; i -= 1) assign[trail[i]] = -1;
      trail.length = mark;
      if (exhausted) return false;
    }
    return false;
  };

  const satisfiable = search();
  if (!satisfiable) return { atoms: null, decisions, exhausted };

  const atoms = new Map<string, boolean>();
  for (const [key, v] of atomVars) atoms.set(key, assign[v] === 1);
  return { atoms, decisions, exhausted: false };
}
