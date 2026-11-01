import { useState } from 'react';
import type { Model } from '../logic/model';
import type { Claim } from '../state/argument';
import { evaluate } from '../logic/eval';
import { collectSignature } from '../logic/ast';
import type { Vocabulary } from '../types';

interface CountermodelViewProps {
  models: Model[];
  vocabulary: Vocabulary;
  claims: Claim[];
  conclusionId: string | null;
}

function objectName(model: Model, object: string, vocabulary: Vocabulary): string {
  const symbol = Object.keys(model.consts).find((key) => model.consts[key] === object);
  if (symbol) return vocabulary.constants[symbol]?.name ?? symbol;
  const named = Object.values(model.consts);
  const unnamed = model.objects.filter((item) => !named.includes(item));
  const index = unnamed.indexOf(object);
  if (index === 0) return 'one thing';
  if (index === 1) return 'another thing';
  return `thing ${index + 1}`;
}

export function CountermodelView({ models, vocabulary, claims, conclusionId }: CountermodelViewProps) {
  const [shown, setShown] = useState(0);
  if (models.length === 0) return null;
  const model = models[Math.min(shown, models.length - 1)] ?? models[0];

  const relevant = claims.filter(
    (claim) => claim.formula && (claim.useAsPremise || claim.id === conclusionId),
  );
  const signature = collectSignature(relevant.map((claim) => claim.formula!));
  const predicates = [...signature.preds.entries()].filter(([pred]) => pred !== '=');

  return (
    <section className="panel" aria-label="Counterexample">
      <header className="panel__head">
        <h2>A situation where the premises hold and the conclusion fails</h2>
        {models.length > 1 && (
          <div className="pager">
            <button type="button" className="link" onClick={() => setShown((shown + models.length - 1) % models.length)}>
              ←
            </button>
            <span>
              {Math.min(shown, models.length - 1) + 1} of {models.length}
            </span>
            <button type="button" className="link" onClick={() => setShown((shown + 1) % models.length)}>
              →
            </button>
          </div>
        )}
      </header>

      <p className="hint">The only things that exist here:</p>
      <p className="model__objects">
        {model.objects.map((object) => objectName(model, object, vocabulary)).join(', ')}
      </p>

      <dl className="model__facts">
        {predicates.map(([pred, arity]) => {
          const word = vocabulary.words[pred];
          const tuples = model.preds[pred] ?? [];
          const label = word ? word.one : pred;
          const value =
            tuples.length === 0
              ? 'nothing'
              : tuples
                  .map((tuple) =>
                    tuple.length === 2
                      ? `${objectName(model, tuple[0], vocabulary)} → ${objectName(model, tuple[1], vocabulary)}`
                      : objectName(model, tuple[0], vocabulary),
                  )
                  .join(', ');
          return (
            <div key={pred} className="model__fact">
              <dt className={arity === 2 ? 'mono' : ''}>{label}</dt>
              <dd>{value}</dd>
            </div>
          );
        })}
      </dl>

      <h3 className="model__check-title">Check your sentences here</h3>
      <ul className="model__checks">
        {relevant.map((claim) => {
          const truth = evaluate(claim.formula!, model);
          const isConclusion = claim.id === conclusionId;
          return (
            <li key={claim.id} className={truth ? 'check check--true' : 'check check--false'}>
              <span className="check__mark" aria-hidden>
                {truth ? '✓' : '✗'}
              </span>
              <span>
                <span className="visually-hidden">{truth ? 'true:' : 'false:'} </span>
                {claim.text}
                {isConclusion && <span className="check__conclusion"> (the conclusion)</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
