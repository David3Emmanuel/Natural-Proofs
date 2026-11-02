import { useMemo, useRef, useState } from 'react';
import type { NamedThing, Predicate, Sentence, Term, Vocabulary, Word } from '../types';
import type { Claim } from '../state/argument';
import { materialize, newClaim } from '../state/argument';
import { createWord, formulaText, slugify, uniqueSymbol, withPhrasing } from '../state/vocabulary';
import { sentenceWordingOptions, subjectWordingOptions, objectWordingOptions } from '../surface/realize';
import { pretty } from '../logic/pretty';
import { parseFormula } from '../logic/parser';

export interface AddPayload {
  claim: Claim;
  newWords: Word[];
  newThings: NamedThing[];
}

interface ComposerProps {
  open: boolean;
  /** Which list the finished sentence will join. */
  target: 'definitions' | 'premises' | 'conclusions';
  vocabulary: Vocabulary;
  /** When set, the composer edits this claim instead of adding a new one. */
  initial?: Claim | null;
  onClose(): void;
  onAdd(payload: AddPayload): void;
}

const blankAtom = (pred = ''): Predicate => ({ kind: 'atom', pred, objects: [] });
const blankPredication = (): Sentence => ({
  kind: 'predication',
  subject: { kind: 'np', quantifier: 'every', variable: 'x' },
  predicate: blankAtom(),
});
const blankDefinition = (): Sentence => ({
  kind: 'definition',
  defined: '',
  variable: 'x',
  body: blankAtom(),
});
const blankJoin = (): Sentence => ({
  kind: 'impl',
  left: blankPredication(),
  right: blankPredication(),
});

const isConnective = (sentence: Sentence): boolean =>
  sentence.kind === 'not' || sentence.kind === 'and' || sentence.kind === 'or' || sentence.kind === 'impl' || sentence.kind === 'iff';

function unaryWords(vocabulary: Vocabulary): Word[] {
  return Object.values(vocabulary.words).filter((word) => word.arity === 1);
}

function binaryWords(vocabulary: Vocabulary): Word[] {
  return Object.values(vocabulary.words).filter((word) => word.arity === 2);
}

function things(vocabulary: Vocabulary): NamedThing[] {
  return Object.values(vocabulary.constants);
}

interface EditorProps {
  vocabulary: Vocabulary;
  freshVar(): string;
  onNewWord(kind: 'word' | 'word2', done: (symbol: string) => void): void;
  onNewThing(done: (symbol: string) => void): void;
}

interface CreatorRequest {
  kind: 'word' | 'word2' | 'constant';
  done(symbol: string): void;
}

/* ---------- pickers ---------- */

function WordPicker({
  value,
  onChange,
  vocabulary,
  allowRelations,
  onNewWord,
}: {
  value: string;
  onChange(value: string): void;
  vocabulary: Vocabulary;
  allowRelations: boolean;
  onNewWord: EditorProps['onNewWord'];
}) {
  return (
    <span className="picker">
      <select
        aria-label="Choose a word"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">choose…</option>
        {unaryWords(vocabulary).map((word) => (
          <option key={word.symbol} value={word.symbol}>
            {word.label}
          </option>
        ))}
        {allowRelations &&
          binaryWords(vocabulary).map((word) => (
            <option key={word.symbol} value={word.symbol}>
              {word.label} (two things)
            </option>
          ))}
      </select>
      <button type="button" className="link" onClick={() => onNewWord('word', onChange)}>
        + new word
      </button>
      {allowRelations && (
        <button type="button" className="link" onClick={() => onNewWord('word2', onChange)}>
          + new relation
        </button>
      )}
    </span>
  );
}

function ThingPicker({
  value,
  onChange,
  vocabulary,
  onNewThing,
}: {
  value: string;
  onChange(value: string): void;
  vocabulary: Vocabulary;
  onNewThing: EditorProps['onNewThing'];
}) {
  return (
    <span className="picker">
      <select aria-label="Choose a name" value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">choose…</option>
        {things(vocabulary).map((thing) => (
          <option key={thing.symbol} value={thing.symbol}>
            {thing.name}
          </option>
        ))}
      </select>
      <button type="button" className="link" onClick={() => onNewThing(onChange)}>
        + new name
      </button>
    </span>
  );
}

/* ---------- predicate ---------- */

function AtomFields({
  value,
  onChange,
  vocabulary,
  allowRelations,
  self,
  onNewWord,
  onNewThing,
  freshVar,
}: EditorProps & {
  value: Extract<Predicate, { kind: 'atom' }>;
  onChange(value: Predicate): void;
  allowRelations: boolean;
  self?: string;
}) {
  const word = value.pred === '=' ? undefined : vocabulary.words[value.pred];
  const isBinary = value.pred === '=' || word?.arity === 2;
  const setWord = (symbol: string): void => {
    if (symbol === '=') {
      onChange({ kind: 'atom', pred: '=', objects: [{ kind: 'name', symbol: things(vocabulary)[0]?.symbol ?? '' }] });
      return;
    }
    const chosen = vocabulary.words[symbol];
    onChange({ kind: 'atom', pred: symbol, objects: chosen?.arity === 2 ? [{ kind: 'name', symbol: things(vocabulary)[0]?.symbol ?? '' }] : [] });
  };
  return (
    <div className="atom-fields">
      <WordPicker value={value.pred} onChange={setWord} vocabulary={vocabulary} allowRelations={allowRelations} onNewWord={onNewWord} />
      {allowRelations && (
        <label className="check">
          <input
            type="checkbox"
            checked={value.pred === '='}
            onChange={(event) => setWord(event.target.checked ? '=' : '')}
          />
          is the same thing as
        </label>
      )}
      {isBinary && value.pred !== '=' && (
        <button
          type="button"
          className="link"
          onClick={() => onChange({ ...value, passive: !value.passive })}
        >
          {value.passive ? 'say it the other way' : 'say it the other way'}
        </button>
      )}
      {isBinary && (
        <span className="object-slot">
          <span className="slot__label">the other thing</span>
          <TermEditor
            value={value.objects[0] ?? { kind: 'name', symbol: '' }}
            onChange={(object) => onChange({ ...value, objects: [object] })}
            vocabulary={vocabulary}
            allowRelations={false}
            namesOnly={value.pred === '='}
            self={self}
            onNewWord={onNewWord}
            onNewThing={onNewThing}
            freshVar={freshVar}
          />
        </span>
      )}
    </div>
  );
}

function PredicateEditor({
  value,
  onChange,
  ...props
}: EditorProps & {
  value: Predicate;
  onChange(value: Predicate): void;
  allowRelations?: boolean;
  self?: string;
}) {
  const { vocabulary } = props;
  if (value.kind === 'not') {
    return (
      <div className="predicate-block">
        <p className="hint">It is not the case that …</p>
        <PredicateEditor {...props} value={value.inner} onChange={(inner) => onChange({ ...value, inner })} />
        <button type="button" className="link" onClick={() => onChange(value.inner)}>
          remove “not”
        </button>
      </div>
    );
  }
  if (value.kind === 'and' || value.kind === 'or') {
    return (
      <div className="predicate-block">
        <select
          className="connective"
          aria-label="How the parts are joined"
          value={value.kind}
          onChange={(event) => onChange({ ...value, kind: event.target.value as 'and' | 'or' })}
        >
          <option value="and">and</option>
          <option value="or">or</option>
        </select>
        <PredicateEditor {...props} value={value.left} onChange={(left) => onChange({ ...value, left })} />
        <PredicateEditor {...props} value={value.right} onChange={(right) => onChange({ ...value, right })} />
        <button type="button" className="link" onClick={() => onChange(value.left)}>
          remove the joined part
        </button>
      </div>
    );
  }
  const atom = value as Extract<Predicate, { kind: 'atom' }>;
  return (
    <div className="predicate-block">
      <AtomFields {...props} value={atom} onChange={onChange} allowRelations={props.allowRelations ?? true} />      <div className="row wrap">
        <button
          type="button"
          className="pill"
          disabled={!atom.pred}
          onClick={() => onChange({ kind: 'not', inner: atom })}
        >
          not
        </button>
        <button
          type="button"
          className="pill"
          disabled={!atom.pred}
          onClick={() => onChange({ kind: 'and', left: atom, right: blankAtom() })}
        >
          and…
        </button>
        <button
          type="button"
          className="pill"
          disabled={!atom.pred}
          onClick={() => onChange({ kind: 'or', left: atom, right: blankAtom() })}
        >
          or…
        </button>
      </div>
      {atom.pred && !vocabulary.words[atom.pred] && atom.pred !== '=' && (
        <p className="error">That word isn't in the vocabulary.</p>
      )}
    </div>
  );
}

/* ---------- terms ---------- */

function TermEditor({
  value,
  onChange,
  namesOnly = false,
  self,
  ...props
}: EditorProps & {
  value: Term;
  onChange(value: Term): void;
  namesOnly?: boolean;
  allowRelations?: boolean;
  /** The subject's variable, when the subject is a bound thing ("itself"). */
  self?: string;
}) {
  const { vocabulary, freshVar } = props;
  const isSelf = value.kind === 'var' && self !== undefined && value.name === self;
  const kind = value.kind === 'name' ? 'name' : value.kind === 'np' ? value.quantifier : isSelf ? 'self' : 'name';
  const choose = (next: string): void => {
    if (next === 'self' && self) {
      onChange({ kind: 'var', name: self });
      return;
    }
    if (next === 'name') {
      onChange({ kind: 'name', symbol: things(vocabulary)[0]?.symbol ?? '' });
      return;
    }
    onChange({ kind: 'np', quantifier: next as 'every' | 'some' | 'no', variable: freshVar(), where: undefined });
  };
  const chooser = namesOnly ? null : (
    <select aria-label="Which thing" value={kind} onChange={(event) => choose(event.target.value)}>
      <option value="name">a name</option>
      {self && <option value="self">itself</option>}
      <option value="some">some</option>
      <option value="every">every</option>
      <option value="no">no</option>
    </select>
  );

  if (isSelf) {
    return <div className="term-editor">{chooser}</div>;
  }

  if (value.kind === 'name' || value.kind === 'var') {
    return (
      <div className="term-editor">
        {chooser}
        <ThingPicker
          value={value.kind === 'name' ? value.symbol : ''}
          onChange={(symbol) => onChange({ kind: 'name', symbol })}
          vocabulary={vocabulary}
          onNewThing={props.onNewThing}
        />
      </div>
    );
  }
  return (
    <div className="term-editor">
      {chooser}
      <select
        aria-label="The kind"
        value={value.where && value.where.kind === 'atom' ? value.where.pred : ''}
        onChange={(event) =>
          onChange(
            event.target.value
              ? { ...value, where: blankAtom(event.target.value) }
              : { ...value, where: undefined },
          )
        }
      >
        <option value="">thing</option>
        {unaryWords(vocabulary).map((word) => (
          <option key={word.symbol} value={word.symbol}>
            {word.label}
          </option>
        ))}
      </select>
      {value.where && value.where.kind !== 'atom' && (
        <PredicateEditor
          {...props}
          value={value.where}
          onChange={(where) => onChange({ ...value, where })}
          allowRelations={false}
          self={value.variable}
        />
      )}
      {value.where && value.where.kind === 'atom' && value.where.pred && (
        <button
          type="button"
          className="link"
          onClick={() =>
            onChange({ ...value, where: { kind: 'and', left: value.where!, right: blankAtom() } })
          }
        >
          and…
        </button>
      )}
      {value.where && (
        <div className="wording-list wording-list--inline">
          {objectWordingOptions(value, vocabulary).map((option) => (
            <button
              key={option.id}
              type="button"
              className={`wording ${value.wording === option.id ? 'wording--on' : ''}`}
              onClick={() => onChange({ ...value, wording: option.id })}
            >
              <span className="wording__text">{option.text}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- sentence ---------- */

function SubjectEditor({
  value,
  onChange,
  ...props
}: EditorProps & {
  value: Term;
  onChange(value: Term): void;
}) {
  const { vocabulary } = props;
  const kind = value.kind === 'name' ? 'name' : value.kind === 'np' ? value.quantifier : 'name';
  const chooseKind = (next: string): void => {
    if (next === 'name') {
      onChange({ kind: 'name', symbol: things(vocabulary)[0]?.symbol ?? '' });
      return;
    }
    onChange({
      kind: 'np',
      quantifier: next as 'every' | 'some' | 'no',
      variable: props.freshVar(),
      where: value.kind === 'np' ? value.where : undefined,
    });
  };
  return (
    <div className="subject-editor">
      <div className="row wrap">
        <label className="slot">
          <span className="slot__label">Who or what?</span>
          <select value={kind} onChange={(event) => chooseKind(event.target.value)}>
            <option value="name">a name</option>
            <option value="every">every</option>
            <option value="some">some</option>
            <option value="no">no</option>
          </select>
        </label>
        {value.kind === 'name' && (
          <ThingPicker
            value={value.symbol}
            onChange={(symbol) => onChange({ kind: 'name', symbol })}
            vocabulary={vocabulary}
            onNewThing={props.onNewThing}
          />
        )}
        {value.kind === 'np' && (
          <label className="slot">
            <span className="slot__label">the kind</span>
            <select
              value={value.where && value.where.kind === 'atom' ? value.where.pred : ''}
              onChange={(event) =>
                onChange({
                  ...value,
                  where: event.target.value ? blankAtom(event.target.value) : undefined,
                })
              }
            >
              <option value="">thing</option>
              {unaryWords(vocabulary).map((word) => (
                <option key={word.symbol} value={word.symbol}>
                  {word.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {value.kind === 'np' && value.where && value.where.kind !== 'atom' && (
          <PredicateEditor
            {...props}
            value={value.where}
            onChange={(where) => onChange({ ...value, where })}
            self={value.variable}
          />
        )}
        {value.kind === 'np' && value.where && value.where.kind === 'atom' && value.where.pred && (
          <>
            <button
              type="button"
              className="link"
              onClick={() => onChange({ ...value, where: { kind: 'and', left: value.where!, right: blankAtom() } })}
            >
              and…
            </button>
            <button type="button" className="link" onClick={() => onChange({ ...value, where: undefined })}>
              no kind
            </button>
          </>
        )}
      </div>
      {value.kind === 'np' && value.where && (
        <div className="wording-list wording-list--inline">
          {subjectWordingOptions(value, vocabulary).map((option) => (
            <button
              key={option.id}
              type="button"
              className={`wording ${value.wording === option.id ? 'wording--on' : ''}`}
              onClick={() => onChange({ ...value, wording: option.id })}
            >
              <span className="wording__text">{option.text}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SentenceFields({
  value,
  onChange,
  target,
  ...props
}: EditorProps & {
  value: Sentence;
  onChange(value: Sentence): void;
  target: ComposerProps['target'];
}) {
  const { vocabulary } = props;
  if (value.kind === 'definition') {
    return (
      <div className="sentence-fields">
        <label className="slot">
          <span className="slot__label">The word being defined</span>
          <select
            value={value.defined}
            onChange={(event) => onChange({ ...value, defined: event.target.value })}
          >
            <option value="">choose…</option>
            {unaryWords(vocabulary).map((word) => (
              <option key={word.symbol} value={word.symbol}>
                {word.label}
              </option>
            ))}
          </select>
        </label>
        <p className="hint">A thing is that word exactly when it …</p>
        <PredicateEditor
          {...props}
          value={value.body}
          onChange={(body) => onChange({ ...value, body })}
          self={value.variable}
        />
      </div>
    );
  }
  if (value.kind === 'predication') {
    return (
      <div className="sentence-fields">
        <SubjectEditor {...props} value={value.subject} onChange={(subject) => onChange({ ...value, subject })} />
        <p className="hint">What do you say about it?</p>
        <PredicateEditor
          {...props}
          value={value.predicate}
          onChange={(predicate) => onChange({ ...value, predicate })}
          self={value.subject.kind === 'np' ? value.subject.variable : undefined}
        />
      </div>
    );
  }
  if (value.kind === 'not') {
    return (
      <div className="sentence-fields">
        <p className="hint">It is not the case that …</p>
        <SentenceFields {...props} target={target} value={value.inner} onChange={(inner) => onChange({ ...value, inner })} />
        <button type="button" className="link" onClick={() => onChange(value.inner)}>
          remove “not”
        </button>
      </div>
    );
  }
  const connective = value.kind;
  return (
    <div className="sentence-fields">
      <select
        className="connective"
        aria-label="How the sentences are joined"
        value={connective}
        onChange={(event) => onChange({ ...value, kind: event.target.value as 'and' | 'or' | 'impl' | 'iff' })}
      >
        <option value="and">and</option>
        <option value="or">or</option>
        <option value="impl">if…then</option>
        <option value="iff">if and only if</option>
      </select>
      <div className="joined-sentence">
        <SentenceFields {...props} target={target} value={value.left} onChange={(left) => onChange({ ...value, left })} />
      </div>
      <div className="joined-sentence">
        <SentenceFields {...props} target={target} value={value.right} onChange={(right) => onChange({ ...value, right })} />
      </div>
    </div>
  );
}

/* ---------- composer ---------- */

export function Composer({ open, target, vocabulary, initial, onClose, onAdd }: ComposerProps) {
  const [draft, setDraft] = useState<Sentence | null>(
    initial?.sentence ?? (target === 'definitions' ? blankDefinition() : null),
  );
  const [customText, setCustomText] = useState(initial?.text ?? '');
  const [editedText, setEditedText] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [rawText, setRawText] = useState(initial?.raw ?? '');
  const [newWords, setNewWords] = useState<Word[]>([]);
  const [newThings, setNewThings] = useState<NamedThing[]>([]);
  const [creator, setCreator] = useState<CreatorRequest | null>(null);
  const [creatorName, setCreatorName] = useState('');
  const [creatorPhrase, setCreatorPhrase] = useState('');
  const counter = useRef(0);

  const merged = useMemo<Vocabulary>(
    () => ({
      words: { ...vocabulary.words, ...Object.fromEntries(newWords.map((word) => [word.symbol, word])) },
      constants: {
        ...vocabulary.constants,
        ...Object.fromEntries(newThings.map((thing) => [thing.symbol, thing])),
      },
    }),
    [vocabulary, newWords, newThings],
  );

  if (!open) return null;

  const freshVar = (): string => {
    counter.current += 1;
    // "x" is the subject/definition variable; new noun phrases start at "y".
    const names = ['y', 'z', 'w', 'v', 'u', 't'];
    const index = counter.current;
    return index <= names.length ? names[index - 1] : `x${index}`;
  };

  const editorProps: EditorProps = {
    vocabulary: merged,
    freshVar,
    onNewWord: (kind, done) => {
      setCreator({ kind, done });
      setCreatorName('');
      setCreatorPhrase('');
    },
    onNewThing: (done) => {
      setCreator({ kind: 'constant', done });
      setCreatorName('');
      setCreatorPhrase('');
    },
  };

  const built = draft ? materialize(draft, merged) : null;
  const previewFormula = built && 'formula' in built ? built.formula : null;
  const generatedText = built && 'text' in built ? built.text : '';
  const problem = built && 'error' in built ? built.error : null;

  const rawParsed = advanced ? parseFormula(rawText) : null;
  const editedValue = editedText ? customText : generatedText;
  const finalText = editedValue.trim();
  const canAdd = advanced
    ? Boolean(rawParsed?.formula) && (customText.trim().length > 0 || rawText.trim().length > 0)
    : Boolean(previewFormula) && Boolean(finalText);

  const finishCreator = (): void => {
    if (!creator || !creatorName.trim()) return;
    if (creator.kind === 'constant') {
      const symbol = uniqueSymbol(merged, slugify(creatorName, 'thing'));
      const thing = { symbol, name: creatorName.trim() };
      setNewThings((list) => [...list, thing]);
      creator.done(symbol);
    } else {
      const arity = creator.kind === 'word2' ? 2 : 1;
      const symbol = uniqueSymbol(merged, slugify(creatorName, 'property'));
      let word = createWord(symbol, creatorName.trim(), arity);
      const phrase = creatorPhrase.trim();
      if (phrase) word = arity === 1 ? withPhrasing(word, phrase) : { ...word, one: phrase };
      setNewWords((list) => [...list, word]);
      creator.done(symbol);
    }
    setCreator(null);
  };

  const add = (): void => {
    if (!canAdd) return;
    const base = advanced
      ? {
          text: customText.trim() || rawText.trim(),
          formula: rawParsed?.formula ?? null,
          raw: rawText,
          source: 'raw' as const,
        }
      : {
          text: finalText,
          formula: previewFormula,
          source: 'built' as const,
          sentence: draft ?? undefined,
        };
    const claim = newClaim(initial ? { ...base, id: initial.id } : base);
    onAdd({ claim, newWords, newThings });
  };

  const title = initial ? 'Edit the sentence' : 'Add a sentence';
  const definitionTarget = target === 'definitions';

  return (
    <div
      className="overlay"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet composer">
        <header className="sheet__head">
          <h2>{title}</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <div className="sheet__body">
          <p className="hint">
            {definitionTarget
              ? 'This will be added as a definition. It fixes what a word means, rather than saying how the world is.'
              : target === 'conclusions'
                ? 'This will be added as a conclusion, checked against every definition and premise.'
                : 'This will be added as a premise.'}
          </p>
          {!definitionTarget && (
            <button
              type="button"
              className="link"
              onClick={() => setAdvanced(!advanced)}
              aria-expanded={advanced}
            >
              {advanced ? '− Go back to building it from words' : '+ Write the formula myself'}
            </button>
          )}

          {advanced && !definitionTarget ? (
            <div className="advanced">
              <p className="hint">
                Everyone else can ignore this. Use <span className="mono">all x</span>,{' '}
                <span className="mono">exists x</span>, <span className="mono">-&gt;</span>,{' '}
                <span className="mono">&amp;</span>, <span className="mono">|</span>,{' '}
                <span className="mono">~</span>.
              </p>
              <textarea
                className="mono-input"
                value={rawText}
                onChange={(event) => setRawText(event.target.value)}
                rows={2}
                aria-label="The formula"
              />
              {rawParsed?.issues.map((issue, index) => (
                <p key={index} className="error">
                  {issue.message}
                </p>
              ))}
              {rawText.trim() && rawParsed?.formula && (
                <div className="formula-line">
                  <span className="mono">{pretty(rawParsed.formula)}</span>
                </div>
              )}
            </div>
          ) : draft ? (
            <>
              <div className="builder-preview">
                <p className="builder-preview__text">
                  {generatedText || 'Your sentence will appear here.'}
                </p>
                {previewFormula && (
                  <div className="formula-line">
                    <span className="mono">{formulaText(previewFormula, merged)}</span>
                  </div>
                )}
              </div>

              {!initial && !definitionTarget && (
                <div className="row wrap">
                  <button
                    type="button"
                    className="link"
                    onClick={() => setDraft(blankPredication())}
                  >
                    start over with one sentence
                  </button>
                  {draft.kind !== 'definition' && !isConnective(draft) && (
                    <button type="button" className="link" onClick={() => setDraft(blankJoin())}>
                      join two sentences instead
                    </button>
                  )}
                </div>
              )}

              <SentenceFields
                {...editorProps}
                target={target}
                value={draft}
                onChange={(next) => {
                  setDraft(next);
                  setEditedText(false);
                }}
              />

              <section className="composer__block">
                <h3>How would you say it?</h3>
                <div className="wording-list">
                  {sentenceWordingOptions(draft, merged).map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={`wording ${draft.wording === option.id ? 'wording--on' : ''}`}
                      onClick={() => {
                        setDraft({ ...draft, wording: option.id });
                        setEditedText(false);
                      }}
                    >
                      <span className="wording__text">{option.text}</span>
                    </button>
                  ))}
                </div>
              </section>

              {creator ? (
                <div className="creator">
                  <label className="slot">
                    <span className="slot__label">
                      {creator.kind === 'constant' ? 'The name' : 'The word (man, beard, citizen)'}
                    </span>
                    <input
                      value={creatorName}
                      onChange={(event) => setCreatorName(event.target.value)}
                      placeholder={creator.kind === 'constant' ? 'Socrates' : 'beard'}
                      autoFocus
                    />
                  </label>
                  {creator.kind !== 'constant' && (
                    <label className="slot">
                      <span className="slot__label">How you'd say it about one thing (optional)</span>
                      <input
                        value={creatorPhrase}
                        onChange={(event) => setCreatorPhrase(event.target.value)}
                        placeholder={creator.kind === 'word2' ? 'loves' : 'is a man, has a beard, is mortal'}
                      />
                    </label>
                  )}
                  <div className="row">
                    <button type="button" className="button button--primary" onClick={finishCreator}>
                      Use it
                    </button>
                    <button type="button" className="link" onClick={() => setCreator(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}

              {previewFormula && (
                <section className="composer__block">
                  <h3>The sentence</h3>
                  <input
                    className="sentence-input"
                    value={editedValue}
                    onChange={(event) => {
                      setEditedText(true);
                      setCustomText(event.target.value);
                    }}
                    placeholder={generatedText || 'How the sentence should read'}
                    aria-label="The sentence"
                  />
                </section>
              )}

              {problem && <p className="error">{problem}</p>}
            </>
          ) : (
            <div className="composer__starter">
              <button type="button" className="choice choice--on" onClick={() => setDraft(blankPredication())}>
                <span className="choice__title">A sentence</span>
                <span className="choice__blurb">One thing, a kind of thing, or everything.</span>
              </button>
              <button type="button" className="choice" onClick={() => setDraft(blankJoin())}>
                <span className="choice__title">Two sentences joined</span>
                <span className="choice__blurb">Not, and, or, if…then.</span>
              </button>
            </div>
          )}
        </div>

        <footer className="sheet__foot">
          <button type="button" className="link" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="button button--primary" onClick={add} disabled={!canAdd}>
            {initial ? 'Update the sentence' : 'Add the sentence'}
          </button>
        </footer>
      </div>
    </div>
  );
}
