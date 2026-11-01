import { useMemo, useState } from 'react';
import type {
  Condition,
  ConditionClause,
  NamedThing,
  Sentence,
  SentenceFill,
  ShapeId,
  Vocabulary,
  Word,
} from '../types';
import { isCondition } from '../types';
import type { Claim } from '../state/argument';
import { materialize, newClaim } from '../state/argument';
import { createWord, formulaText, slugify, uniqueSymbol, withPhrasing } from '../state/vocabulary';
import { SEED_PATTERNS, patternsForShape, resolveOption } from '../surface/patterns';
import type { Pattern } from '../surface/patterns';
import { missingForms, realizeSentence } from '../surface/realize';
import { SHAPES } from '../logic/shapes';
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
  customPatterns: Pattern[];
  onClose(): void;
  onAdd(payload: AddPayload): void;
}

const GROUPS: Array<{ id: 'particular' | 'general' | 'combine'; label: string; blurb: string }> = [
  { id: 'particular', label: 'About one thing', blurb: 'A sentence about a named thing.' },
  { id: 'general', label: 'About a kind of thing', blurb: 'A sentence about every, some, or no such thing.' },
  { id: 'combine', label: 'Two sentences joined', blurb: 'Not, and, or, if…then.' },
];

type GroupId = (typeof GROUPS)[number]['id'];

interface NodeState {
  group: GroupId;
  shape: ShapeId | null;
  pattern: Pattern | null;
  ambiguous: Pattern | null;
  fills: Record<string, string | Condition>;
}

const EMPTY_NODE: NodeState = { group: 'general', shape: null, pattern: null, ambiguous: null, fills: {} };

const childPath = (path: string, role: string): string => (path ? `${path}.${role}` : role);

/** The fills of a node, without needing its own wording to be chosen yet. */
function buildFills(nodes: Record<string, NodeState>, path: string): Record<string, SentenceFill> | null {
  const node = nodes[path];
  if (!node?.shape) return null;
  const spec = SHAPES[node.shape];
  const fills: Record<string, SentenceFill> = {};
  for (const role of spec.roles) {
    if (role.kind === 'claim') {
      const child = buildSentence(nodes, childPath(path, role.id));
      if (!child) return null;
      fills[role.id] = child;
    } else {
      const value = node.fills[role.id];
      if (!value) return null;
      fills[role.id] = value;
    }
  }
  return fills;
}

function buildSentence(nodes: Record<string, NodeState>, path: string): Sentence | null {
  const node = nodes[path];
  if (!node?.shape || !node.pattern) return null;
  const fills = buildFills(nodes, path);
  if (!fills) return null;
  return {
    shape: node.shape,
    patternId: node.pattern.id,
    template: node.pattern.template,
    negated: node.pattern.negated,
    fills,
  };
}

interface NodeEditorProps {
  path: string;
  title?: string;
  depth: number;
  /** When set, this node can only use that shape (the definitions section). */
  onlyShape?: ShapeId;
  nodes: Record<string, NodeState>;
  setNode(path: string, patch: Partial<NodeState>): void;
  vocabulary: Vocabulary;
  patterns: Pattern[];
  onAddWord(word: Word): void;
  onAddThing(thing: NamedThing): void;
}

function NodeEditor({
  path,
  title,
  depth,
  onlyShape,
  nodes,
  setNode,
  vocabulary,
  patterns,
  onAddWord,
  onAddThing,
}: NodeEditorProps) {
  const node = nodes[path] ?? EMPTY_NODE;
  const shape = node.shape ? SHAPES[node.shape] : null;
  const fills = fillForNode(nodes, path);
  const [creator, setCreator] = useState<{ role: string; kind: 'word' | 'word2' | 'constant' } | null>(null);
  const [creatorName, setCreatorName] = useState('');
  const [creatorPhrase, setCreatorPhrase] = useState('');

  const shapePatterns = node.shape ? patternsForShape(patterns, node.shape) : [];

  const realizeCandidate = (candidate: Pattern): string => {
    if (!node.shape || !fills) return candidate.template;
    try {
      return realizeSentence(
        {
          shape: node.shape,
          patternId: candidate.id,
          template: candidate.template,
          negated: candidate.negated,
          fills,
        },
        vocabulary,
      );
    } catch {
      return candidate.template;
    }
  };

  const chooseShape = (id: ShapeId): void => {
    setNode(path, { shape: id, pattern: null, ambiguous: null, fills: {} });
  };

  const choosePattern = (candidate: Pattern): void => {
    if (candidate.ambiguity) {
      setNode(path, { ambiguous: candidate, pattern: null });
      return;
    }
    setNode(path, { pattern: candidate, ambiguous: null });
  };

  const beginCreate = (role: string, kind: 'word' | 'word2' | 'constant'): void => {
    setCreator({ role, kind });
    setCreatorName('');
    setCreatorPhrase('');
  };

  const finishCreate = (): void => {
    if (!creator || !creatorName.trim()) return;
    if (creator.kind === 'constant') {
      const symbol = uniqueSymbol(vocabulary, slugify(creatorName, 'thing'));
      onAddThing({ symbol, name: creatorName.trim() });
      setNode(path, { fills: { ...node.fills, [creator.role]: symbol } });
    } else {
      const symbol = uniqueSymbol(vocabulary, slugify(creatorName, 'property'));
      const arity = creator.kind === 'word2' ? 2 : 1;
      let word = createWord(symbol, creatorName.trim(), arity);
      const phrase = creatorPhrase.trim();
      if (phrase) word = arity === 1 ? withPhrasing(word, phrase) : { ...word, one: phrase };
      onAddWord(word);
      const current = node.fills[creator.role];
      if (current && typeof current === 'object') {
        setNode(path, {
          fills: {
            ...node.fills,
            [creator.role]: { ...current, clauses: [...current.clauses, { symbol }] },
          },
        });
      } else {
        setNode(path, { fills: { ...node.fills, [creator.role]: symbol } });
      }
    }
    setCreator(null);
  };

  return (
    <div className={`node ${depth > 0 ? 'node--child' : ''}`}>
      {title && <p className="node__title">{title}</p>}

      {!node.shape && (
        <>
          {onlyShape ? (
            <div className="composer__shapes">
              <button type="button" className="pill" onClick={() => chooseShape(onlyShape)}>
                {SHAPES[onlyShape].label}
              </button>
            </div>
          ) : (
            <>
              <div className="composer__groups" role="tablist" aria-label="Kind of sentence">
                {GROUPS.map((group) => (
                  <button
                    key={group.id}
                    type="button"
                    role="tab"
                    aria-selected={node.group === group.id}
                    className={`choice ${node.group === group.id ? 'choice--on' : ''}`}
                    onClick={() => setNode(path, { group: group.id })}
                  >
                    <span className="choice__title">{group.label}</span>
                    <span className="choice__blurb">{group.blurb}</span>
                  </button>
                ))}
              </div>

              <div className="composer__shapes">
                {Object.values(SHAPES)
                  .filter((item) => item.group === node.group)
                  .map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`pill ${node.shape === item.id ? 'pill--on' : ''}`}
                      onClick={() => chooseShape(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
              </div>
            </>
          )}
        </>
      )}

      {shape && (
        <>
          <div className="node__head">
            <p className="node__shape">{shape.label}</p>
            {!onlyShape && (
              <button type="button" className="link" onClick={() => setNode(path, { shape: null, pattern: null, ambiguous: null, fills: {} })}>
                choose another kind
              </button>
            )}
          </div>

          <section className="composer__block">
            <h3>Which words?</h3>
            {depth === 0 && (
              <p className="hint">
                Choose them here. Parts that are whole sentences are written inside this one. A “how
                it is” part can hold two or more ways of being, joined by “and” or “or”; to join two
                whole claims instead, choose Two sentences joined.
              </p>
            )}
            <div className="slots">
              {shape.roles.map((role) => {
                if (role.kind === 'claim') {
                  return (
                    <div key={role.id} className="slot-sentence">
                      <NodeEditor
                        path={childPath(path, role.id)}
                        title={role.prompt}
                        depth={depth + 1}
                        nodes={nodes}
                        setNode={setNode}
                        vocabulary={vocabulary}
                        patterns={patterns}
                        onAddWord={onAddWord}
                        onAddThing={onAddThing}
                      />
                    </div>
                  );
                }
                if (role.kind === 'word' && role.form === 'predicate' && shape.conditions !== false) {
                  return (
                    <div key={role.id} className="slot">
                      <span className="slot__label">{role.prompt}</span>
                      <div className="slot__controls">
                        <PredicateSlot
                          value={node.fills[role.id]}
                          vocabulary={vocabulary}
                          onChange={(next) => setNode(path, { fills: { ...node.fills, [role.id]: next } })}
                        />
                        <button type="button" className="link" onClick={() => beginCreate(role.id, 'word')}>
                          + new word
                        </button>
                      </div>
                    </div>
                  );
                }
                const current = node.fills[role.id];
                const currentWord = typeof current === 'string' ? current : '';
                return (
                  <label key={role.id} className="slot">
                    <span className="slot__label">{role.prompt}</span>
                    <span className="slot__controls">
                      <select
                        value={currentWord}
                        onChange={(event) =>
                          setNode(path, { fills: { ...node.fills, [role.id]: event.target.value } })
                        }
                      >
                        <option value="">choose…</option>
                        {optionsFor(role.kind, vocabulary).map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="link"
                        onClick={() => beginCreate(role.id, role.kind === 'word2' ? 'word2' : role.kind === 'constant' ? 'constant' : 'word')}
                      >
                        + new {role.kind === 'constant' ? 'name' : 'word'}
                      </button>
                    </span>
                  </label>
                );
              })}
            </div>

            {creator && (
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
                  <button type="button" className="button button--primary" onClick={finishCreate}>
                    Use it
                  </button>
                  <button type="button" className="link" onClick={() => setCreator(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </section>

          {fills && (
            <section className="composer__block">
              <h3>How would you say it?</h3>
              <div className="wording-list">
                {(Object.values(fills).some((value) => isCondition(value))
                  ? shapePatterns.filter((candidate) => missingForms(candidate, fills, vocabulary).length === 0)
                  : shapePatterns
                ).map((candidate) => {
                  const problems = missingForms(candidate, fills, vocabulary);
                  return (
                    <button
                      key={candidate.id}
                      type="button"
                      className={`wording ${node.pattern?.id === candidate.id ? 'wording--on' : ''} ${
                        candidate.ambiguity ? 'wording--ambiguous' : ''
                      }`}
                      onClick={() => choosePattern(candidate)}
                      disabled={problems.length > 0}
                      title={problems[0]}
                    >
                      <span className="wording__text">{realizeCandidate(candidate)}</span>
                      {candidate.ambiguity && <span className="wording__flag">two readings</span>}
                      {problems.length > 0 && <span className="wording__flag">{problems[0]}</span>}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {node.ambiguous && (
            <section className="composer__block notice notice--ask">
              <h3>{node.ambiguous.ambiguity?.prompt}</h3>
              <div className="row wrap">
                {node.ambiguous.ambiguity?.options.map((option) => (
                  <button
                    key={option.label}
                    type="button"
                    className="pill"
                    onClick={() =>
                      setNode(path, { pattern: resolveOption(node.ambiguous!, option), ambiguous: null })
                    }
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          {depth > 0 && node.pattern && fills && (
            <p className="node__reading">{safeSentence(shape.id, node.pattern, fills, vocabulary)}</p>
          )}
        </>
      )}
    </div>
  );
}

interface PredicateSlotProps {
  value: string | Condition | undefined;
  vocabulary: Vocabulary;
  onChange(value: string | Condition): void;
}

/** A word, or two or more ways of being joined by and/or. */
function PredicateSlot({ value, vocabulary, onChange }: PredicateSlotProps) {
  const condition: Condition | null = value && typeof value === 'object' ? value : null;
  const single = typeof value === 'string' ? value : '';

  if (!condition) {
    return (
      <span className="predicate-slot">
        <select value={single} onChange={(event) => onChange(event.target.value)}>
          <option value="">choose…</option>
          {optionsFor('word', vocabulary).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="link"
          disabled={!single}
          onClick={() => onChange({ connective: 'and', clauses: [{ symbol: single }, { symbol: '' }] })}
        >
          say more
        </button>
      </span>
    );
  }

  const clauses = condition.clauses;
  const emit = (next: ConditionClause[], connective: 'and' | 'or'): void => {
    if (next.length === 1 && !next[0].negated) {
      onChange(next[0].symbol);
      return;
    }
    onChange({ connective, clauses: next });
  };

  return (
    <div className="condition">
      <div className="condition__head">
        <select
          value={condition.connective}
          aria-label="How the parts are joined"
          onChange={(event) => onChange({ ...condition, connective: event.target.value as 'and' | 'or' })}
        >
          <option value="and">all of these</option>
          <option value="or">any of these</option>
        </select>
        {!clauses[0]?.negated && (
          <button type="button" className="link" onClick={() => onChange(clauses[0]?.symbol ?? '')}>
            use one word
          </button>
        )}
      </div>
      {clauses.map((clause, index) => (
        <div key={index} className="condition__row">
          <select
            value={clause.symbol}
            aria-label={`word ${index + 1}`}
            onChange={(event) =>
              emit(
                clauses.map((item, i) => (i === index ? { ...item, symbol: event.target.value } : item)),
                condition.connective,
              )
            }
          >
            <option value="">choose…</option>
            {optionsFor('word', vocabulary).map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <label className="condition__not">
            <input
              type="checkbox"
              checked={Boolean(clause.negated)}
              onChange={(event) =>
                emit(
                  clauses.map((item, i) =>
                    i === index ? { ...item, negated: event.target.checked } : item,
                  ),
                  condition.connective,
                )
              }
            />
            not
          </label>
          <button
            type="button"
            className="link"
            onClick={() => emit(clauses.filter((_, i) => i !== index), condition.connective)}
          >
            remove
          </button>
        </div>
      ))}
      <button
        type="button"
        className="link"
        onClick={() => emit([...clauses, { symbol: '' }], condition.connective)}
      >
        + another
      </button>
    </div>
  );
}

function fillForNode(nodes: Record<string, NodeState>, path: string): Record<string, SentenceFill> | null {
  return buildFills(nodes, path);
}

function safeSentence(
  shape: ShapeId,
  pattern: Pattern,
  fills: Record<string, SentenceFill>,
  vocabulary: Vocabulary,
): string {
  try {
    return realizeSentence(
      { shape, patternId: pattern.id, template: pattern.template, negated: pattern.negated, fills },
      vocabulary,
    );
  } catch {
    return pattern.template;
  }
}

export function Composer({ open, target, vocabulary, customPatterns, onClose, onAdd }: ComposerProps) {
  const [nodes, setNodes] = useState<Record<string, NodeState>>({});
  const [customText, setCustomText] = useState('');
  const [editedText, setEditedText] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [rawText, setRawText] = useState('');
  const [newWords, setNewWords] = useState<Word[]>([]);
  const [newThings, setNewThings] = useState<NamedThing[]>([]);

  const merged = useMemo<Vocabulary>(
    () => ({
      words: { ...vocabulary.words, ...Object.fromEntries(newWords.map((w) => [w.symbol, w])) },
      constants: {
        ...vocabulary.constants,
        ...Object.fromEntries(newThings.map((t) => [t.symbol, t])),
      },
    }),
    [vocabulary, newWords, newThings],
  );

  if (!open) return null;

  const allPatterns = [...SEED_PATTERNS, ...customPatterns];
  const patterns = allPatterns;
  const setNode = (path: string, patch: Partial<NodeState>): void => {
    setNodes((current) => ({ ...current, [path]: { ...(current[path] ?? EMPTY_NODE), ...patch } }));
  };

  const reset = (): void => {
    setNodes({});
    setCustomText('');
    setEditedText(false);
    setAdvanced(false);
    setRawText('');
    setNewWords([]);
    setNewThings([]);
  };

  const close = (): void => {
    reset();
    onClose();
  };

  const rootSentence = buildSentence(nodes, '');
  const built = rootSentence ? materialize(rootSentence, merged) : null;
  const previewFormula = built && 'formula' in built ? built.formula : null;
  const generatedText = built && 'text' in built ? built.text : '';
  const problem = built && 'error' in built ? built.error : null;

  const rawParsed = advanced ? parseFormula(rawText) : null;
  const editedValue = editedText ? customText : generatedText;
  const finalText = editedValue.trim();

  const canAdd = advanced
    ? Boolean(rawParsed?.formula) && (customText.trim().length > 0 || rawText.trim().length > 0)
    : Boolean(previewFormula) && Boolean(finalText);

  const add = (): void => {
    if (!canAdd) return;
    const sentence = advanced ? undefined : (rootSentence ?? undefined);
    const claim = advanced
      ? newClaim({
          text: customText.trim() || rawText.trim(),
          formula: rawParsed?.formula ?? null,
          raw: rawText,
          source: 'raw',
        })
      : newClaim({
          text: finalText,
          formula: previewFormula,
          source: 'built',
          sentence,
        });
    onAdd({ claim, newWords, newThings });
    reset();
  };

  return (
    <div
      className="overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Add a sentence"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="sheet composer">
        <header className="sheet__head">
          <h2>Add a sentence</h2>
          <button type="button" className="icon-button" onClick={close} aria-label="Close">
            ×
          </button>
        </header>

        <div className="sheet__body">
          <p className="hint">
            {target === 'conclusions'
              ? 'This will be added as a conclusion, checked against every definition and premise.'
              : target === 'definitions'
                ? 'This will be added as a definition. It fixes what a word means, rather than saying how the world is.'
                : 'This will be added as a premise.'}
          </p>
          {target !== 'definitions' && (
            <button
              type="button"
              className="link"
              onClick={() => setAdvanced(!advanced)}
              aria-expanded={advanced}
            >
              {advanced ? '− Go back to building it from words' : '+ Write the formula myself'}
            </button>
          )}

          {advanced ? (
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
          ) : (
            <>
              <NodeEditor
                path=""
                depth={0}
                onlyShape={target === 'definitions' ? 'definition' : undefined}
                nodes={nodes}
                setNode={setNode}
                vocabulary={merged}
                patterns={patterns}
                onAddWord={(word) => setNewWords((list) => [...list, word])}
                onAddThing={(thing) => setNewThings((list) => [...list, thing])}
              />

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
                  <div className="formula-line">
                    <span className="mono">{formulaText(previewFormula, merged)}</span>
                  </div>
                </section>
              )}

              {problem && <p className="error">{problem}</p>}
            </>
          )}
        </div>

        <footer className="sheet__foot">
          <button type="button" className="link" onClick={close}>
            Cancel
          </button>
          <button type="button" className="button button--primary" onClick={add} disabled={!canAdd}>
            Add the sentence
          </button>
        </footer>
      </div>
    </div>
  );
}

function optionsFor(kind: string, vocabulary: Vocabulary): Array<{ value: string; label: string }> {
  if (kind === 'word') {
    return Object.values(vocabulary.words)
      .filter((word) => word.arity === 1)
      .map((word) => ({ value: word.symbol, label: word.label }));
  }
  if (kind === 'word2') {
    return Object.values(vocabulary.words)
      .filter((word) => word.arity === 2)
      .map((word) => ({ value: word.symbol, label: word.label }));
  }
  return Object.values(vocabulary.constants).map((thing) => ({ value: thing.symbol, label: thing.name }));
}
