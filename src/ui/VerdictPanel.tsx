import type { ConclusionCheck } from '../logic/entailment';

interface VerdictPanelProps {
  check: ConclusionCheck;
  label: string;
}

/** The answer for one conclusion, in three-way terms rather than valid/invalid. */
export function VerdictPanel({ check, label }: VerdictPanelProps) {
  if (check.status === 'must-be-true') {
    return (
      <section className="verdict verdict--valid" aria-live="polite">
        <p className="verdict__eyebrow">{label}</p>
        <h2 className="verdict__title">It must be true.</h2>
        <p className="verdict__body">
          In every situation where the premises hold, this is true. The checker closed a refutation of
          its denial rather than failing to find a counterexample.
        </p>
      </section>
    );
  }

  if (check.status === 'must-be-false') {
    return (
      <section className="verdict verdict--false" aria-live="polite">
        <p className="verdict__eyebrow">{label}</p>
        <h2 className="verdict__title">It must be false.</h2>
        <p className="verdict__body">
          In every situation where the premises hold, this is false. The checker proved the negation,
          so there is no counterexample to show.
        </p>
      </section>
    );
  }

  if (check.status === 'undetermined') {
    return (
      <section className="verdict verdict--undetermined" aria-live="polite">
        <p className="verdict__eyebrow">{label}</p>
        <h2 className="verdict__title">It cannot be determined.</h2>
        <p className="verdict__body">
          The premises allow this to be true and allow it to be false. Both situations are shown
          below.
        </p>
      </section>
    );
  }

  if (check.status === 'inconsistent') {
    return (
      <section className="verdict verdict--warn" aria-live="polite">
        <p className="verdict__eyebrow">{label}</p>
        <h2 className="verdict__title">These premises can't all be true.</h2>
        <p className="verdict__body">
          When the premises contradict each other, anything at all would follow, so no answer about
          this sentence would mean anything. Fix the premises first.
        </p>
      </section>
    );
  }

  const unknown =
    check.positive.status === 'unknown'
      ? check.positive
      : check.negative?.status === 'unknown'
        ? check.negative
        : null;

  return (
    <section className="verdict verdict--unknown" aria-live="polite">
      <p className="verdict__eyebrow">{label}</p>
      <h2 className="verdict__title">I couldn't settle this one.</h2>
      <p className="verdict__body">
        {unknown
          ? `The checker stopped at situations of up to ${unknown.maxObjects} things (${unknown.reason === 'budget' ? 'step budget' : 'no countermodel found'}), so this is unknown, not an answer.`
          : 'The checker stopped before it could decide this one.'}
      </p>
    </section>
  );
}
