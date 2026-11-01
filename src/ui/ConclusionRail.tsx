import type { AbductionResult } from '../logic/abduction';
import type { Formula } from '../logic/ast';
import type { Analysis } from '../state/analysis';
import type { ArgumentDoc } from '../state/argument';
import { claimLabel } from '../state/argument';
import type { Vocabulary } from '../types';
import { AssumptionCards } from './AssumptionCards';
import { CountermodelView } from './CountermodelView';
import { StatusBadge } from './StatusBadge';
import { VerdictPanel } from './VerdictPanel';

interface ConclusionRailProps {
  analysis: Analysis;
  doc: ArgumentDoc;
  vocabulary: Vocabulary;
  focusedId: string | null;
  onFocus(id: string): void;
  onCheck(): void;
  onAddConclusion(): void;
  assumptions: AbductionResult | null;
  onAddAssumption(formula: Formula): void;
  onAddAssumptionPair(first: Formula, second: Formula): void;
}

/** The right rail: one conclusion at a time, with the rest one click away. */
export function ConclusionRail({
  analysis,
  doc,
  vocabulary,
  focusedId,
  onFocus,
  onCheck,
  onAddConclusion,
  assumptions,
  onAddAssumption,
  onAddAssumptionPair,
}: ConclusionRailProps) {
  if (analysis.issues.length > 0) {
    return (
      <>
        <section className="verdict verdict--idle" aria-live="polite">
          <p className="verdict__eyebrow">Before checking</p>
          <h2 className="verdict__title">Not ready yet</h2>
          <ul className="verdict__issues">
            {analysis.issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
          <div className="row wrap">
            {doc.conclusions.length === 0 && (
              <button type="button" className="button button--primary" onClick={onAddConclusion}>
                Add a conclusion
              </button>
            )}
            <button type="button" className="button button--ghost" onClick={onCheck}>
              Check again
            </button>
          </div>
        </section>
      </>
    );
  }

  if (analysis.conclusions.length === 0) return null;

  if (analysis.inconsistent) {
    return <VerdictPanel check={analysis.conclusions[0].check} label="The premises" />;
  }

  const focused =
    analysis.conclusions.find((entry) => entry.claim.id === focusedId) ?? analysis.conclusions[0];
  const index = analysis.conclusions.findIndex((entry) => entry.claim === focused.claim);
  const label = `Conclusion ${claimLabel('conclusions', index)}`;

  return (
    <>
      {analysis.conclusions.length > 1 && (
        <nav className="conclusion-tabs" aria-label="Conclusions">
          {analysis.conclusions.map((entry, position) => (
            <button
              key={entry.claim.id}
              type="button"
              className={`conclusion-tab ${entry.claim.id === focused.claim.id ? 'conclusion-tab--on' : ''}`}
              onClick={() => onFocus(entry.claim.id)}
            >
              <span className="conclusion-tab__label">{claimLabel('conclusions', position)}</span>
              <StatusBadge status={entry.check.status} />
            </button>
          ))}
        </nav>
      )}

      {assumptions && (
        <AssumptionCards
          assumptions={assumptions}
          vocabulary={vocabulary}
          onAdd={onAddAssumption}
          onAddBoth={onAddAssumptionPair}
        />
      )}

      <VerdictPanel check={focused.check} label={label} />

      {focused.check.status === 'undetermined' && (
        <>
          {focused.check.positive.status === 'invalid' && (
            <CountermodelView
              models={focused.check.positive.models}
              vocabulary={vocabulary}
              premises={[...doc.definitions, ...doc.premises]}
              conclusion={focused.claim}
              heading="A situation where it fails"
            />
          )}
          {focused.check.negative?.status === 'invalid' && (
            <CountermodelView
              models={focused.check.negative.models}
              vocabulary={vocabulary}
              premises={[...doc.definitions, ...doc.premises]}
              conclusion={focused.claim}
              heading="A situation where it holds"
            />
          )}
        </>
      )}
    </>
  );
}
