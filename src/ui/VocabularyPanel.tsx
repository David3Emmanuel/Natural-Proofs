import { useState } from 'react';
import type { NamedThing, Vocabulary, Word } from '../types';
import { createWord, slugify, uniqueSymbol, withPhrasing } from '../state/vocabulary';
import { pluralize } from '../surface/plural';

interface VocabularyPanelProps {
  open: boolean;
  vocabulary: Vocabulary;
  onClose(): void;
  onUpsertWord(word: Word): void;
  onRemoveWord(symbol: string): void;
  onUpsertThing(thing: NamedThing): void;
  onRemoveThing(symbol: string): void;
}

export function VocabularyPanel({
  open,
  vocabulary,
  onClose,
  onUpsertWord,
  onRemoveWord,
  onUpsertThing,
  onRemoveThing,
}: VocabularyPanelProps) {
  const [label, setLabel] = useState('');
  const [phrase, setPhrase] = useState('');
  const [arity, setArity] = useState<1 | 2>(1);
  const [thingName, setThingName] = useState('');

  if (!open) return null;

  const addWord = (): void => {
    if (!label.trim()) return;
    const symbol = uniqueSymbol(vocabulary, slugify(label, 'property'));
    let word = createWord(symbol, label.trim(), arity);
    if (phrase.trim()) {
      word = arity === 1 ? withPhrasing(word, phrase.trim()) : { ...word, one: phrase.trim() };
    }
    onUpsertWord(word);
    setLabel('');
    setPhrase('');
  };

  const addThing = (): void => {
    if (!thingName.trim()) return;
    const symbol = uniqueSymbol(vocabulary, slugify(thingName, 'thing'));
    onUpsertThing({ symbol, name: thingName.trim() });
    setThingName('');
  };

  /** Renaming a word updates the noun forms that were only ever derived from it,
   * so "every ___" never keeps saying the old name. */
  const renameWord = (word: Word, label: string): void => {
    const nounWasDerived = word.noun === word.label;
    const next: Word = { ...word, label };
    if (nounWasDerived) {
      next.noun = label;
      next.nouns = pluralize(label);
    }
    onUpsertWord(next);
  };

  return (
    <div
      className="overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Words in this argument"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet sheet--wide">
        <header className="sheet__head">
          <h2>Words in this argument</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <div className="sheet__body">
          <p className="hint">
            Every word here is yours. Change how a word reads and every sentence the app writes with
            it follows suit, including the formula, which is written in your words. The formula's
            meaning never changes.
          </p>

          <h3>Words</h3>
          {Object.values(vocabulary.words).length === 0 && <p className="hint">No words yet.</p>}
          <ul className="word-list">
            {Object.values(vocabulary.words).map((word) => (
              <li key={word.symbol} className="word">
                <div className="word__head">
                  <input
                    className="word__label"
                    value={word.label}
                    aria-label={`The word ${word.label}`}
                    onChange={(event) => renameWord(word, event.target.value)}
                  />
                  <span className="word__arity">{word.arity === 1 ? 'one thing' : 'two things'}</span>
                  <button type="button" className="link link--danger" onClick={() => onRemoveWord(word.symbol)}>
                    remove
                  </button>
                </div>
                <div className="word__forms">
                  {word.arity === 1 ? (
                    <>
                      <label>
                        <span>about one</span>
                        <input
                          value={word.one}
                          onChange={(event) => onUpsertWord(withPhrasing(word, event.target.value))}
                          placeholder="is a man"
                        />
                      </label>
                      <label>
                        <span>about several</span>
                        <input
                          value={word.many}
                          onChange={(event) => onUpsertWord({ ...word, many: event.target.value })}
                          placeholder="are men"
                        />
                      </label>
                      <label>
                        <span>every ___</span>
                        <input
                          value={word.noun}
                          onChange={(event) => onUpsertWord({ ...word, noun: event.target.value })}
                          placeholder="man"
                        />
                      </label>
                      <label>
                        <span>all ___</span>
                        <input
                          value={word.nouns}
                          onChange={(event) => onUpsertWord({ ...word, nouns: event.target.value })}
                          placeholder="men"
                        />
                      </label>
                    </>
                  ) : (
                    <>
                      <label>
                        <span>between the two</span>
                        <input
                          value={word.one}
                          onChange={(event) => onUpsertWord({ ...word, one: event.target.value })}
                          placeholder="loves"
                        />
                      </label>
                      <label>
                        <span>other way round</span>
                        <input
                          value={word.passive ?? ''}
                          onChange={(event) => onUpsertWord({ ...word, passive: event.target.value })}
                          placeholder="is loved by"
                        />
                      </label>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>

          <div className="word-add">
            <label>
              <span>New word</span>
              <input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="beard" />
            </label>
            <label>
              <span>About</span>
              <select value={arity} onChange={(event) => setArity(Number(event.target.value) as 1 | 2)}>
                <option value={1}>one thing</option>
                <option value={2}>two things</option>
              </select>
            </label>
            <label className="word-add__phrase">
              <span>How you'd say it (optional)</span>
              <input
                value={phrase}
                onChange={(event) => setPhrase(event.target.value)}
                placeholder={arity === 1 ? 'has a beard' : 'loves'}
              />
            </label>
            <button type="button" className="button button--small" onClick={addWord}>
              Add
            </button>
          </div>

          <h3>Names</h3>
          {Object.values(vocabulary.constants).length === 0 && <p className="hint">No names yet.</p>}
          <ul className="word-list word-list--names">
            {Object.values(vocabulary.constants).map((thing) => (
              <li key={thing.symbol} className="word word--name">
                <input
                  className="word__label"
                  value={thing.name}
                  aria-label={`The name ${thing.name}`}
                  onChange={(event) => onUpsertThing({ ...thing, name: event.target.value })}
                />
                <button type="button" className="link link--danger" onClick={() => onRemoveThing(thing.symbol)}>
                  remove
                </button>
              </li>
            ))}
          </ul>
          <div className="word-add">
            <label>
              <span>New name</span>
              <input
                value={thingName}
                onChange={(event) => setThingName(event.target.value)}
                placeholder="Socrates"
              />
            </label>
            <button type="button" className="button button--small" onClick={addThing}>
              Add
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
