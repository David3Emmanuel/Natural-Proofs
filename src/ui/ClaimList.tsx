import type { Claim } from '../state/argument';
import type { Pattern } from '../surface/patterns';
import type { Vocabulary } from '../types';
import { ClaimRow } from './ClaimRow';

interface ClaimListProps {
  claims: Claim[];
  conclusionId: string | null;
  showFormulas: boolean;
  readings: Record<string, string>;
  duplicates: string[][];
  patterns: Pattern[];
  vocabulary: Vocabulary;
  onUpdate(id: string, patch: Partial<Claim>): void;
  onRemove(id: string): void;
  onSetConclusion(id: string): void;
  onMove(id: string, direction: -1 | 1): void;
  onChangeWording(id: string, pattern: Pattern): void;
  onAdd(): void;
}

export function ClaimList({
  claims,
  conclusionId,
  showFormulas,
  readings,
  duplicates,
  patterns,
  vocabulary,
  onUpdate,
  onRemove,
  onSetConclusion,
  onMove,
  onChangeWording,
  onAdd,
}: ClaimListProps) {
  const numberFor = (id: string): number => claims.findIndex((claim) => claim.id === id) + 1;
  const duplicateNumbers = (id: string): number[] =>
    (duplicates.find((group) => group.includes(id)) ?? []).filter((other) => other !== id).map(numberFor);

  return (
    <section className="document" aria-label="The argument">
      <ol className="claims">
        {claims.map((claim, index) => (
          <ClaimRow
            key={claim.id}
            claim={claim}
            index={index}
            isConclusion={claim.id === conclusionId}
            showFormulas={showFormulas}
            reading={readings[claim.id]}
            duplicateWith={duplicateNumbers(claim.id)}
            wordingOptions={claim.sentence ? patterns.filter((pattern) => pattern.shape === claim.sentence?.shape) : []}
            vocabulary={vocabulary}
            canMoveUp={index > 0}
            canMoveDown={index < claims.length - 1}
            onUpdate={(patch) => onUpdate(claim.id, patch)}
            onRemove={() => onRemove(claim.id)}
            onSetConclusion={() => onSetConclusion(claim.id)}
            onMove={(direction) => onMove(claim.id, direction)}
            onChangeWording={(pattern) => onChangeWording(claim.id, pattern)}
          />
        ))}
      </ol>

      <button type="button" className="add-claim" onClick={onAdd}>
        <span aria-hidden>+</span> Add a sentence
      </button>

      {claims.length > 0 && (
        <p className="document__hint">
          The sentence marked <span className="mono">⊢</span> is the conclusion. The rest are the
          premises it is supposed to follow from.
        </p>
      )}
    </section>
  );
}
