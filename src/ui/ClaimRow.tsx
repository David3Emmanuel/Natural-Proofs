import { useEffect, useRef, useState } from 'react';
import type { Claim, ClaimListId } from '../state/argument';
import type { Pattern } from '../surface/patterns';
import type { Vocabulary } from '../types';
import type { ConclusionStatus } from '../logic/entailment';
import { parseFormula } from '../logic/parser';
import { pretty } from '../logic/pretty';
import { formulaText } from '../state/vocabulary';
import { realizeSentence, missingForms } from '../surface/realize';
import { StatusBadge } from './StatusBadge';

interface ClaimRowProps {
  claim: Claim;
  /** "1", "2", … for premises; "C1", "C2", … for conclusions. */
  label: string;
  role: ClaimListId;
  showFormulas: boolean;
  reading?: string;
  /** Labels of other sentences that say the same thing. */
  duplicateWith: string[];
  wordingOptions: Pattern[];
  vocabulary: Vocabulary;
  canMoveUp: boolean;
  canMoveDown: boolean;
  badge?: ConclusionStatus;
  focused?: boolean;
  onUpdate(patch: Partial<Claim>): void;
  onRemove(): void;
  onMove(direction: -1 | 1): void;
  onChangeWording(pattern: Pattern): void;
  /** Absent for definitions, which stay in their own list. */
  onTransfer?(): void;
  onDetails?: () => void;
}

function normalize(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[.!?;:,]+$/g, '')
    .replace(/\s+/g, ' ');
}

export function ClaimRow({
  claim,
  label,
  role,
  showFormulas,
  reading,
  duplicateWith,
  wordingOptions,
  vocabulary,
  canMoveUp,
  canMoveDown,
  badge,
  focused,
  onUpdate,
  onRemove,
  onMove,
  onChangeWording,
  onTransfer,
  onDetails,
}: ClaimRowProps) {
  const [editingFormula, setEditingFormula] = useState(false);
  const [draft, setDraft] = useState(claim.raw ?? (claim.formula ? pretty(claim.formula, { ascii: true }) : ''));
  const [draftIssue, setDraftIssue] = useState<string | null>(null);
  const [wordingOpen, setWordingOpen] = useState(false);
  const wordingRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!wordingOpen) return;
    const onPointerDown = (event: MouseEvent): void => {
      if (!wordingRef.current?.contains(event.target as Node)) setWordingOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setWordingOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [wordingOpen]);

  const openFormula = (): void => {
    setDraft(claim.raw ?? (claim.formula ? pretty(claim.formula, { ascii: true }) : ''));
    setDraftIssue(null);
    setEditingFormula(true);
  };

  const applyFormula = (): void => {
    const result = parseFormula(draft);
    if (!result.formula) {
      setDraftIssue(result.issues[0]?.message ?? 'That is not a formula I can read.');
      return;
    }
    onUpdate({ formula: result.formula, raw: draft, source: 'raw', sentence: undefined, issue: undefined });
    setEditingFormula(false);
  };

  const wordingChoices = claim.sentence
    ? wordingOptions
        .filter((option) => missingForms(option, claim.sentence!.fills, vocabulary).length === 0)
        .map((option) => {
          let sentence = option.template;
          try {
            sentence = realizeSentence(
              {
                ...claim.sentence!,
                patternId: option.id,
                template: option.template,
                negated: option.negated,
              },
              vocabulary,
            );
          } catch {
            // fall back to the template when a word form is missing
          }
          return { option, sentence };
        })
    : [];

  const showReading = Boolean(reading) && normalize(reading!) !== normalize(claim.text);
  const kindWord = role === 'premises' ? 'premise' : 'conclusion';

  return (
    <li className={`claim claim--${role} ${focused ? 'claim--focused' : ''}`}>
      <div className="claim__marker" aria-hidden>
        {label}
      </div>

      <div className="claim__body">
        {badge && (
          <p className="claim__badge-row">
            <StatusBadge status={badge} />
          </p>
        )}

        <textarea
          className="claim__text"
          value={claim.text}
          rows={Math.max(1, Math.ceil((claim.text.length + 1) / 52))}
          onChange={(event) => onUpdate({ text: event.target.value })}
          aria-label={`The sentence for ${kindWord} ${label}`}
          placeholder="Say it in your own words"
        />

        {showFormulas && (
          <div className="claim__formula">
            {claim.formula ? (
              <>
                <span className="mono claim__symbols">{formulaText(claim.formula, vocabulary)}</span>
                {showReading && <span className="claim__reading">{reading}</span>}
              </>
            ) : (
              <span className="claim__missing">no formula for this sentence yet</span>
            )}
          </div>
        )}

        {claim.issue && <p className="error error--small">{claim.issue}</p>}

        {duplicateWith.length > 0 && (
          <p className="note">This says the same thing as {duplicateWith.join(' and ')}.</p>
        )}

        {editingFormula && (
          <div className="claim__editor">
            <label className="visually-hidden" htmlFor={`formula-${claim.id}`}>
              The formula
            </label>
            <textarea
              id={`formula-${claim.id}`}
              className="mono-input"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              rows={2}
              spellCheck={false}
            />
            {draftIssue && <p className="error error--small">{draftIssue}</p>}
            <div className="row">
              <button type="button" className="button button--small" onClick={applyFormula}>
                Use this formula
              </button>
              <button type="button" className="link" onClick={() => setEditingFormula(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="claim__actions">
          {role === 'conclusions' && onDetails && (
            <button type="button" className="link" onClick={onDetails}>
              details
            </button>
          )}
          {onTransfer && (
            <button type="button" className="link" onClick={onTransfer}>
              {role === 'premises' ? 'move to conclusions' : 'move to premises'}
            </button>
          )}
          {!editingFormula && (
            <button type="button" className="link" onClick={openFormula}>
              formula
            </button>
          )}
          {wordingChoices.length > 1 && (
            <div className="wording-pop" ref={wordingRef}>
              <button
                type="button"
                className="link"
                aria-expanded={wordingOpen}
                aria-haspopup="true"
                onClick={() => setWordingOpen((open) => !open)}
              >
                say it another way
              </button>
              {wordingOpen && (
                <ul role="listbox" aria-label="Another way to say it">
                  {wordingChoices.map(({ option, sentence }) => (
                    <li key={option.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={option.id === claim.sentence?.patternId}
                        className={`wording-option ${option.id === claim.sentence?.patternId ? 'wording-option--on' : ''}`}
                        onClick={() => {
                          onChangeWording(option);
                          setWordingOpen(false);
                        }}
                      >
                        {sentence}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <button type="button" className="link" onClick={() => onMove(-1)} disabled={!canMoveUp}>
            up
          </button>
          <button type="button" className="link" onClick={() => onMove(1)} disabled={!canMoveDown}>
            down
          </button>
          <button type="button" className="link link--danger" onClick={onRemove}>
            remove
          </button>
        </div>
      </div>
    </li>
  );
}
