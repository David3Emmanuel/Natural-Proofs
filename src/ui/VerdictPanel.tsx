import type { Analysis } from '../state/analysis';

interface VerdictPanelProps {
  analysis: Analysis;
  onCheck(): void;
}

export function VerdictPanel({ analysis, onCheck }: VerdictPanelProps) {
  const { verdict, issues } = analysis;

  if (issues.length > 0 && !verdict) {
    return (
      <section className="verdict verdict--idle" aria-live="polite">
        <p className="verdict__eyebrow">Before checking</p>
        <h2 className="verdict__title">Not ready yet</h2>
        <ul className="verdict__issues">
          {issues.map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
        <button type="button" className="button button--ghost" onClick={onCheck}>
          Check again
        </button>
      </section>
    );
  }

  if (!verdict) {
    return (
      <section className="verdict verdict--idle" aria-live="polite">
        <p className="verdict__eyebrow">Ready</p>
        <h2 className="verdict__title">Nothing checked yet</h2>
        <button type="button" className="button" onClick={onCheck}>
          Check the argument
        </button>
      </section>
    );
  }

  if (verdict.status === 'valid') {
    return (
      <section className="verdict verdict--valid" aria-live="polite">
        <p className="verdict__eyebrow">Every situation checked</p>
        <h2 className="verdict__title">It follows.</h2>
        <p className="verdict__body">
          There is no way for the premises to be true and the conclusion false. The checker closed a
          proof rather than failing to find a counterexample.
        </p>
      </section>
    );
  }

  if (verdict.status === 'invalid') {
    return (
      <section className="verdict verdict--invalid" aria-live="polite">
        <p className="verdict__eyebrow">A counterexample exists</p>
        <h2 className="verdict__title">It does not follow.</h2>
        <p className="verdict__body">
          Every premise can be true while the conclusion is false. Here is a situation where that
          happens.
        </p>
      </section>
    );
  }

  if (verdict.status === 'inconsistent') {
    return (
      <section className="verdict verdict--warn" aria-live="polite">
        <p className="verdict__eyebrow">The premises rule everything out</p>
        <h2 className="verdict__title">These premises can't all be true.</h2>
        <p className="verdict__body">
          When the premises contradict each other, anything at all would count as following, so the
          check says nothing useful about your argument. Fix the premises first.
        </p>
      </section>
    );
  }

  return (
    <section className="verdict verdict--unknown" aria-live="polite">
      <p className="verdict__eyebrow">Undetermined</p>
      <h2 className="verdict__title">I couldn't settle this one.</h2>
      <p className="verdict__body">
        No counterexample turned up among situations of up to {verdict.maxObjects} things, but the
        proof search ran out of budget before finishing ({verdict.reason === 'budget' ? 'step budget' : 'search finished without a proof'}). Treat this as unknown, not as valid.
      </p>
    </section>
  );
}
