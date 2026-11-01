import type { AbductionResult } from '../logic/abduction';
import type { Formula } from '../logic/ast';
import type { Vocabulary } from '../types';
import { describeSentence } from '../logic/describe';
import { formulaText, phraseBook } from '../state/vocabulary';
import { pretty } from '../logic/pretty';

interface AssumptionCardsProps {
  assumptions: AbductionResult;
  vocabulary: Vocabulary;
  onAdd(formula: Formula): void;
  onAddBoth(first: Formula, second: Formula): void;
}

export function AssumptionCards({ assumptions, vocabulary, onAdd, onAddBoth }: AssumptionCardsProps) {
  const book = phraseBook(vocabulary);
  const { singles, pairs, contradictions, hollow } = assumptions;
  const hasSuggestions = singles.length > 0 || pairs.length > 0;

  return (
    <section className="panel" aria-label="Hidden assumptions">
      {hasSuggestions ? (
        <>
          <header className="panel__head">
            <h2>What the argument is taking for granted</h2>
          </header>
          <p className="hint">
            These are not in your premises. Each one was checked by rerunning the argument with it
            added: with it, the conclusion follows.
          </p>

          {singles.length > 0 && (
            <ul className="assumptions">
              {singles.map((suggestion) => (
                <li key={pretty(suggestion.formula)} className="assumption">
                  <p className="assumption__reading">{describeSentence(suggestion.formula, book)}</p>
                  <p className="assumption__formula mono">{formulaText(suggestion.formula, vocabulary)}</p>
                  <div className="assumption__foot">
                    <span className="assumption__why">
                      rules out {suggestion.blocks} of the situations shown
                    </span>
                    <button
                      type="button"
                      className="button button--small button--primary"
                      onClick={() => onAdd(suggestion.formula)}
                    >
                      Add as a premise
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {singles.length === 0 && pairs.length > 0 && (
            <ul className="assumptions">
              {pairs.map((pair) => (
                <li key={pair.map((item) => pretty(item.formula)).join('+')} className="assumption">
                  <p className="assumption__reading">
                    It would take both of these: {describeSentence(pair[0].formula, book)}{' '}
                    {describeSentence(pair[1].formula, book)}
                  </p>
                  <p className="assumption__formula mono">
                    {formulaText(pair[0].formula, vocabulary)} and {formulaText(pair[1].formula, vocabulary)}
                  </p>
                  <div className="assumption__foot">
                    <span className="assumption__why">no single premise was enough</span>
                    <button
                      type="button"
                      className="button button--small button--primary"
                      onClick={() => onAddBoth(pair[0].formula, pair[1].formula)}
                    >
                      Add both
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          <h2 className="panel__title">No missing premise found</h2>
          <p className="hint">
            Nothing from your own words would close the gap as a single extra premise. The argument
            may need a premise outside the words it uses, or the conclusion may need restating.
          </p>
        </>
      )}

      {contradictions.length > 0 && (
        <div className="assumption__contradictions">
          <h3>These would contradict your premises</h3>
          <ul>
            {contradictions.map((formula) => (
              <li key={pretty(formula)}>{describeSentence(formula, book)}</li>
            ))}
          </ul>
        </div>
      )}

      {hollow.length > 0 && (
        <div className="assumption__hollow">
          <h3>These would only work by emptying a kind</h3>
          <p className="hint">
            Each one really does make the conclusion follow — but only by leaving nothing of a kind
            the conclusion talks about. A premise that makes the conclusion true of nothing is not
            something the argument takes for granted.
          </p>
          <ul>
            {hollow.map((repair) => (
              <li key={repair.formulas.map((formula) => pretty(formula)).join('+')}>
                <p className="assumption__reading">
                  {repair.formulas.map((formula) => describeSentence(formula, book)).join(' and ')}
                </p>
                <p className="assumption__why">
                  would leave no {vocabulary.words[repair.empties]?.nouns ?? repair.empties}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="hint hint--quiet">
        Candidates come only from the words your argument already uses. Checked {assumptions.checked}{' '}
        candidate{assumptions.checked === 1 ? '' : 's'}
        {assumptions.exhausted ? ', and the cap was reached' : ''}.
      </p>
    </section>
  );
}
