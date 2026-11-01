export function Legend() {
  return (
    <section className="legend" aria-label="How to read this">
      <p>
        <strong>Follows</strong> means the conclusion must be true whenever the premises are. A{' '}
        <strong>counterexample</strong> is a situation where every premise is true and the conclusion
        is false.
      </p>
      <p className="legend__symbols">
        <span className="mono">∀</span> every · <span className="mono">∃</span> some ·{' '}
        <span className="mono">¬</span> not · <span className="mono">∧</span> and ·{' '}
        <span className="mono">∨</span> or · <span className="mono">→</span> if…then ·{' '}
        <span className="mono">=</span> is the same thing
      </p>
    </section>
  );
}
