import type { Claim, ClaimListId } from '../state/argument';
import { claimLabel } from '../state/argument';
import type { Pattern } from '../surface/patterns';
import type { Vocabulary } from '../types';
import type { ConclusionStatus } from '../logic/entailment';
import { ClaimRow } from './ClaimRow';

interface ClaimSectionProps {
  title: string;
  list: ClaimListId;
  claims: Claim[];
  showFormulas: boolean;
  readings: Record<string, string>;
  duplicates: string[][];
  /** Display labels for every claim in the document, both lists. */
  labels: Record<string, string>;
  badges?: Record<string, ConclusionStatus>;
  focusedId?: string | null;
  patterns: Pattern[];
  vocabulary: Vocabulary;
  onUpdate(id: string, patch: Partial<Claim>): void;
  onRemove(id: string): void;
  onMove(id: string, direction: -1 | 1): void;
  onChangeWording(id: string, pattern: Pattern): void;
  /** Absent for definitions, which stay in their own list. */
  onTransfer?(id: string): void;
  onDetails?(id: string): void;
  onAdd(): void;
  addLabel: string;
  emptyHint?: string;
}

export function ClaimSection({
  title,
  list,
  claims,
  showFormulas,
  readings,
  duplicates,
  labels,
  badges,
  focusedId,
  patterns,
  vocabulary,
  onUpdate,
  onRemove,
  onMove,
  onChangeWording,
  onTransfer,
  onDetails,
  onAdd,
  addLabel,
  emptyHint,
}: ClaimSectionProps) {
  const duplicateLabels = (id: string): string[] =>
    (duplicates.find((group) => group.includes(id)) ?? [])
      .filter((other) => other !== id)
      .map((other) => labels[other] ?? other);

  return (
    <section className="claim-section" aria-label={title}>
      <h2 className="claim-section__title">{title}</h2>
      {claims.length === 0 && emptyHint && <p className="claim-section__empty">{emptyHint}</p>}
      <ol className="claims">
        {claims.map((claim, index) => (
          <ClaimRow
            key={claim.id}
            claim={claim}
            label={claimLabel(list, index)}
            role={list}
            showFormulas={showFormulas}
            reading={readings[claim.id]}
            duplicateWith={duplicateLabels(claim.id)}
            wordingOptions={claim.sentence ? patterns.filter((pattern) => pattern.shape === claim.sentence?.shape) : []}
            vocabulary={vocabulary}
            canMoveUp={index > 0}
            canMoveDown={index < claims.length - 1}
            badge={badges?.[claim.id]}
            focused={claim.id === focusedId}
            onUpdate={(patch) => onUpdate(claim.id, patch)}
            onRemove={() => onRemove(claim.id)}
            onMove={(direction) => onMove(claim.id, direction)}
            onChangeWording={(pattern) => onChangeWording(claim.id, pattern)}
            onTransfer={onTransfer ? () => onTransfer(claim.id) : undefined}
            onDetails={onDetails ? () => onDetails(claim.id) : undefined}
          />
        ))}
      </ol>
      <button type="button" className="add-claim" onClick={onAdd}>
        <span aria-hidden>+</span> {addLabel}
      </button>
    </section>
  );
}
