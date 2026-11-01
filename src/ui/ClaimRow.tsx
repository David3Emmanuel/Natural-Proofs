import { useEffect, useRef, useState } from 'react';
import type { Claim } from '../state/argument';
import type { Pattern } from '../surface/patterns';
import type { Vocabulary } from '../types';
import { parseFormula } from '../logic/parser';
import { pretty } from '../logic/pretty';
import { formulaText } from '../state/vocabulary';
import { realizeSentence } from '../surface/realize';

interface ClaimRowProps {
  claim: Claim;
  index: number;
  isConclusion: boolean;
  showFormulas: boolean;
  reading?: string;
  duplicateWith: number[];
  wordingOptions: Pattern[];
  vocabulary: Vocabulary;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onUpdate(patch: Partial<Claim>): void;
  onRemove(): void;
  onSetConclusion(): void;
  onMove(direction: -1 | 1): void;
  onChangeWording(pattern: Pattern): void;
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
  index,
  isConclusion,
  showFormulas,
  reading,
  duplicateWith,
  wordingOptions,
  vocabulary,
  canMoveUp,
  canMoveDown,
  onUpdate,
  onRemove,
  onSetConclusion,
  onMove,
  onChangeWording,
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
    ? wordingOptions.map((option) => {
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

  return (
    <li className={`claim ${isConclusion ? 'claim--conclusion' : ''}`}>
      <div className="claim__marker" aria-hidden={!isConclusion}>
        {isConclusion ? '⊢' : index + 1}
        {isConclusion && <span className="visually-hidden">conclusion</span>}
      </div>

      <div className="claim__body">
        <textarea
          className="claim__text"
          value={claim.text}
          rows={Math.max(1, Math.ceil((claim.text.length + 1) / 52))}
          onChange={(event) => onUpdate({ text: event.target.value })}
          aria-label={`The sentence for ${isConclusion ? 'the conclusion' : `premise ${index + 1}`}`}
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
          <p className="note">
            This says the same thing as {duplicateWith.map((n) => `sentence ${n}`).join(' and ')}.
          </p>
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
          {!isConclusion && (
            <button type="button" className="link" onClick={onSetConclusion}>
              make this the conclusion
            </button>
          )}
          {!isConclusion && (
            <label className="checkline">
              <input
                type="checkbox"
                checked={claim.useAsPremise}
                onChange={(event) => onUpdate({ useAsPremise: event.target.checked })}
              />
              use as a premise
            </label>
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
