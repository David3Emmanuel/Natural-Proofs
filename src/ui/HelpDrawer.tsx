interface HelpDrawerProps {
  open: boolean;
  onClose(): void;
}

export function HelpDrawer({ open, onClose }: HelpDrawerProps) {
  if (!open) return null;
  return (
    <div
      className="overlay"
      role="dialog"
      aria-modal="true"
      aria-label="How this works"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet sheet--wide">
        <header className="sheet__head">
          <h2>How this works</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <div className="sheet__body prose">
          <h3>The idea</h3>
          <p>
            You write a sentence the way you would say it, then choose a shape to show what it means.
            The shapes are the ones logic has: something has a property, every one of a kind is
            another way, some are, none are, and the connectives <em>not</em>, <em>and</em>,{' '}
            <em>or</em>, <em>if…then</em>.
          </p>
          <p>
            Each sentence ends up with a formula. The formula is what the checker uses, and it is
            shown small under the sentence so you can see what your wording amounts to.
          </p>

          <h3>What the words mean</h3>
          <dl className="glossary">
            <dt>Premise</dt>
            <dd>A sentence you are assuming. Anything not marked ⊢ is a premise.</dd>
            <dt>Conclusion</dt>
            <dd>The sentence marked ⊢ that is supposed to follow from the premises.</dd>
            <dt>Follows</dt>
            <dd>There is no situation in which every premise is true and the conclusion false.</dd>
            <dt>Counterexample</dt>
            <dd>
              One situation where every premise is true and the conclusion is false. The app shows it
              as a list of things and which words hold of them.
            </dd>
            <dt>Hidden assumption</dt>
            <dd>
              A sentence that is not among your premises but that the argument needs. The app tests
              candidates by adding each one and checking again.
            </dd>
          </dl>

          <h3>The symbols, for orientation</h3>
          <ul className="symbols">
            <li>
              <span className="mono">∀x</span> — for every thing x
            </li>
            <li>
              <span className="mono">∃x</span> — there is a thing x
            </li>
            <li>
              <span className="mono">¬</span> — it is not the case that
            </li>
            <li>
              <span className="mono">∧</span> — and; <span className="mono">∨</span> — or
            </li>
            <li>
              <span className="mono">→</span> — if … then …; <span className="mono">↔</span> — exactly
              when
            </li>
            <li>
              <span className="mono">=</span> — is the same thing as
            </li>
          </ul>

          <h3>What the app will not decide for you</h3>
          <ul>
            <li>
              The English sentence and the formula are paired by you. Nothing here reads English.
            </li>
            <li>
              Wording is yours. When a wording can be read two ways, the app asks; when you write
              your own wording, checking it is up to you.
            </li>
            <li>
              The same English can be formalised at different depths — “has a beard” as one property,
              or as a beard that is owned. That choice is yours; the app takes the words you give it.
            </li>
            <li>
              Coverage is bounded: invalid is always shown by a real situation, valid always comes
              from a closed proof, and anything else is reported as undetermined.
            </li>
            <li>Whole numbers, tense and mass nouns are outside what the small wording helpers manage.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
