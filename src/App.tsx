import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { Formula } from './logic/ast';
import { collectSignature } from './logic/ast';
import { describeSentence } from './logic/describe';
import { suggestAssumptions } from './logic/abduction';
import type { AbductionResult } from './logic/abduction';
import type { Pattern } from './surface/patterns';
import { matchSurface } from './surface/match';
import type { AddPayload } from './ui/Composer';
import { Composer } from './ui/Composer';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { ExportDialog } from './ui/ExportDialog';
import { safeName } from './ui/download';
import { ClaimSection } from './ui/ClaimSection';
import { ConclusionRail } from './ui/ConclusionRail';
import { Toolbar } from './ui/Toolbar';
import { Legend } from './ui/Legend';
import { HelpDrawer } from './ui/HelpDrawer';
import { VocabularyPanel } from './ui/VocabularyPanel';
import { STATUS_TEXT } from './ui/StatusBadge';
import { analyze } from './state/analysis';
import { claimLabel, materialize, newClaim } from './state/argument';
import type { Claim, ClaimListId } from './state/argument';
import { initialState, reducer } from './state/reducer';
import { normalizeDoc, saveState } from './state/storage';
import { SEED_PATTERNS } from './surface/patterns';
import { formulaText, phraseBook } from './state/vocabulary';

type Overlay = 'none' | 'composer' | 'words' | 'help';

/** An action that would replace the document, waiting for confirmation. */
type PendingAction =
  | { kind: 'example'; id: string }
  | { kind: 'import'; file: File }
  | { kind: 'new' };

type ToolbarStatus = 'none' | 'settled' | 'open' | 'warn' | 'setup';

function capitalize(text: string): string {
  return text.length > 0 ? text[0].toUpperCase() + text.slice(1) : text;
}

export default function App() {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);
  const [analysisInput, setAnalysisInput] = useState(state);
  const [overlay, setOverlay] = useState<Overlay>('none');
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [exportKind, setExportKind] = useState<'json' | 'markdown' | null>(null);
  const [addTarget, setAddTarget] = useState<ClaimListId>('premises');
  const [focusedId, setFocusedId] = useState<string | null>(state.doc.conclusions[0]?.id ?? null);
  const [checked, setChecked] = useState(false);
  const railRef = useRef<HTMLElement>(null);

  // Checking runs at most two searches per conclusion; it waits for a pause in
  // typing rather than running on every keystroke.
  useEffect(() => {
    const timer = setTimeout(() => setAnalysisInput(state), 180);
    return () => clearTimeout(timer);
  }, [state]);

  const analysis = useMemo(() => analyze(analysisInput), [analysisInput]);
  const patterns = useMemo(() => [...SEED_PATTERNS, ...state.customPatterns], [state.customPatterns]);

  useEffect(() => {
    const timer = setTimeout(() => {
      saveState({
        doc: state.doc,
        vocabulary: state.vocabulary,
        customPatterns: state.customPatterns,
        showFormulas: state.showFormulas,
      });
    }, 500);
    return () => clearTimeout(timer);
  }, [state]);

  useEffect(() => {
    const ids = state.doc.conclusions.map((claim) => claim.id);
    if (ids.length === 0) {
      if (focusedId !== null) setFocusedId(null);
      return;
    }
    if (!focusedId || !ids.includes(focusedId)) setFocusedId(ids[0]);
  }, [state.doc.conclusions, focusedId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        check();
      }
      if (event.key === 'Escape') {
        setOverlay('none');
        setPending(null);
        setExportKind(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const labels = useMemo(() => {
    const map: Record<string, string> = {};
    state.doc.definitions.forEach((claim, index) => {
      map[claim.id] = claimLabel('definitions', index);
    });
    state.doc.premises.forEach((claim, index) => {
      map[claim.id] = claimLabel('premises', index);
    });
    state.doc.conclusions.forEach((claim, index) => {
      map[claim.id] = claimLabel('conclusions', index);
    });
    return map;
  }, [state.doc]);

  const badges = useMemo(
    () => Object.fromEntries(analysis.conclusions.map((entry) => [entry.claim.id, entry.check.status])),
    [analysis],
  );

  const focused = useMemo(
    () => analysis.conclusions.find((entry) => entry.claim.id === focusedId) ?? analysis.conclusions[0] ?? null,
    [analysis, focusedId],
  );

  // Suggestions are only meaningful for a conclusion that could go either way,
  // and only for the one on screen, so the cost of the search stays bounded.
  const assumptions = useMemo<AbductionResult | null>(() => {
    if (!focused || focused.check.status !== 'undetermined') return null;
    const positive = focused.check.positive;
    if (positive.status !== 'invalid' || !focused.claim.formula) return null;
    const signature = collectSignature([...analysis.theoryFormulas, focused.claim.formula]);
    return suggestAssumptions(analysis.theoryFormulas, focused.claim.formula, positive.models, signature, {
      maxChecks: 120,
    });
  }, [focused, analysis.theoryFormulas]);

  const check = (): void => {
    setChecked(true);
    railRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const openComposer = (list: ClaimListId): void => {
    setAddTarget(list);
    setOverlay('composer');
  };

  const addPayload = (payload: AddPayload): void => {
    for (const word of payload.newWords) dispatch({ type: 'upsert-word', word });
    for (const thing of payload.newThings) dispatch({ type: 'upsert-thing', thing });
    dispatch({ type: 'add-claim', list: addTarget, claim: payload.claim });
    if (addTarget === 'conclusions') setFocusedId(payload.claim.id);
    setOverlay('none');
  };

  const changeWording = (id: string, pattern: Pattern): void => {
    const list = (['definitions', 'premises', 'conclusions'] as const).find((candidate) =>
      state.doc[candidate].some((claim) => claim.id === id),
    );
    if (!list) return;
    const claim = state.doc[list].find((item) => item.id === id);
    if (!claim?.sentence) return;
    const next = {
      ...claim.sentence,
      patternId: pattern.id,
      template: pattern.template,
      negated: pattern.negated,
    };
    const result = materialize(next, state.vocabulary);
    if ('error' in result) return;
    dispatch({
      type: 'update-claim',
      list,
      id,
      patch: { text: result.text, formula: result.formula, sentence: next },
    });
  };

  const transfer = (list: ClaimListId, id: string): void => {
    if (list === 'definitions') return;
    const to: ClaimListId = list === 'premises' ? 'conclusions' : 'premises';
    dispatch({ type: 'transfer-claim', from: list, to, id });
    if (to === 'conclusions') setFocusedId(id);
  };

  const focusDetails = (id: string): void => {
    setFocusedId(id);
    railRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const claimForFormula = (formula: Formula): Claim => {
    const matched = matchSurface(formula, state.vocabulary);
    if (matched) {
      const sentence = {
        shape: matched.shape,
        patternId: matched.pattern.id,
        template: matched.pattern.template,
        negated: matched.pattern.negated,
        fills: matched.fills,
      };
      const result = materialize(sentence, state.vocabulary);
      if ('formula' in result) {
        return newClaim({
          text: result.text,
          formula: result.formula,
          source: 'built',
          sentence,
        });
      }
    }
    return newClaim({
      text: describeSentence(formula, phraseBook(state.vocabulary)),
      formula,
      source: 'raw',
    });
  };

  const addSuggestion = (formula: Formula): void => {
    dispatch({ type: 'add-claim', list: 'premises', claim: claimForFormula(formula) });
    setChecked(true);
  };

  const addSuggestionPair = (first: Formula, second: Formula): void => {
    dispatch({
      type: 'add-claims',
      list: 'premises',
      claims: [claimForFormula(first), claimForFormula(second)],
    });
    setChecked(true);
  };

  const jsonText = (): string =>
    JSON.stringify(
      {
        version: 5,
        doc: state.doc,
        vocabulary: state.vocabulary,
        customPatterns: state.customPatterns,
        showFormulas: state.showFormulas,
      },
      null,
      2,
    );

  const markdownText = (): string => {
    const lines = [`# ${state.doc.title}`, '', '## Definitions', ''];
    state.doc.definitions.forEach((claim, index) => {
      lines.push(`${claimLabel('definitions', index)}. ${claim.text}`);
      if (claim.formula) lines.push('', `   \`${formulaText(claim.formula, state.vocabulary)}\``, '');
    });
    if (state.doc.definitions.length === 0) lines.push('(none)', '');
    lines.push('## Premises', '');
    state.doc.premises.forEach((claim, index) => {
      lines.push(`${claimLabel('premises', index)}. ${claim.text}`);
      if (claim.formula) lines.push('', `   \`${formulaText(claim.formula, state.vocabulary)}\``, '');
    });
    if (state.doc.premises.length === 0) lines.push('(none)', '');
    lines.push('## Conclusions', '');
    state.doc.conclusions.forEach((claim, index) => {
      lines.push(`${claimLabel('conclusions', index)}. ${claim.text}`);
      if (claim.formula) lines.push('', `   \`${formulaText(claim.formula, state.vocabulary)}\``, '');
      const entry = analysis.conclusions.find((item) => item.claim.id === claim.id);
      if (entry) lines.push('', `**${capitalize(STATUS_TEXT[entry.check.status])}.**`, '');
    });
    if (state.doc.conclusions.length === 0) lines.push('(none)', '');
    return `${lines.join('\n')}\n`;
  };

  const importJson = async (file: File): Promise<void> => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        doc?: unknown;
        vocabulary?: { words?: unknown; constants?: unknown };
        customPatterns?: unknown;
        showFormulas?: unknown;
      };
      const doc = parsed.doc ? normalizeDoc(parsed.doc as never) : null;
      if (!doc) return;
      dispatch({
        type: 'load-state',
        state: {
          doc,
          vocabulary: (parsed.vocabulary as never) ?? { words: {}, constants: {} },
          customPatterns: Array.isArray(parsed.customPatterns) ? (parsed.customPatterns as never) : [],
          showFormulas: Boolean(parsed.showFormulas),
        },
      });
    } catch {
      // A file that is not one of ours is simply ignored.
    }
  };

  const startNewArgument = (): void => {
    dispatch({
      type: 'load-state',
      state: {
        doc: { title: 'A new argument', definitions: [], premises: [], conclusions: [] },
        vocabulary: { words: {}, constants: {} },
        customPatterns: state.customPatterns,
        showFormulas: state.showFormulas,
      },
    });
    setFocusedId(null);
    setOverlay('none');
  };

  const isEmpty =
    state.doc.definitions.length === 0 &&
    state.doc.premises.length === 0 &&
    state.doc.conclusions.length === 0;

  const requestExample = (id: string): void => {
    if (isEmpty) {
      dispatch({ type: 'load-example', id });
      return;
    }
    setPending({ kind: 'example', id });
  };

  const requestImport = (file: File): void => {
    if (isEmpty) {
      void importJson(file);
      return;
    }
    setPending({ kind: 'import', file });
  };

  const requestNew = (): void => {
    if (isEmpty) {
      startNewArgument();
      return;
    }
    setPending({ kind: 'new' });
  };

  const confirmPending = (): void => {
    const action = pending;
    setPending(null);
    if (!action) return;
    if (action.kind === 'example') dispatch({ type: 'load-example', id: action.id });
    else if (action.kind === 'import') void importJson(action.file);
    else startNewArgument();
  };

  const total = state.doc.conclusions.length;
  const settled = analysis.conclusions.filter(
    (entry) =>
      state.doc.conclusions.some((claim) => claim.id === entry.claim.id) &&
      (entry.check.status === 'must-be-true' || entry.check.status === 'must-be-false'),
  ).length;

  let status: ToolbarStatus;
  let statusText: string;
  if (state.doc.premises.length === 0 && total === 0) {
    status = 'none';
    statusText = 'not checked';
  } else if (analysis.issues.length > 0) {
    status = 'setup';
    statusText = 'needs attention';
  } else if (analysis.inconsistent) {
    status = 'warn';
    statusText = 'premises conflict';
  } else if (total === 0) {
    status = 'none';
    statusText = 'not checked';
  } else if (settled === total) {
    status = 'settled';
    statusText = 'all settled';
  } else {
    status = 'open';
    statusText = `${settled} of ${total} settled`;
  }

  const pendingCopy = pending
    ? pending.kind === 'example'
      ? {
          title: 'Replace this argument?',
          body: 'Loading an example replaces the argument and its words. Save a copy first if you want to keep them.',
          confirm: 'Replace',
        }
      : pending.kind === 'import'
        ? {
            title: 'Open another file?',
            body: 'Opening a file replaces the argument and its words. Save a copy first if you want to keep them.',
            confirm: 'Open it',
          }
        : {
            title: 'Start a new argument?',
            body: 'Starting again clears the argument and its words. Save a copy first if you want to keep them.',
            confirm: 'Start new',
          }
    : null;

  return (
    <div className="app">
      <Toolbar
        title={state.doc.title}
        status={status}
        statusText={statusText}
        showFormulas={state.showFormulas}
        onTitle={(title) => dispatch({ type: 'title', title })}
        onToggleFormulas={() => dispatch({ type: 'toggle-formulas' })}
        onCheck={check}
        onVocabulary={() => setOverlay('words')}
        onHelp={() => setOverlay('help')}
        onNew={requestNew}
        onExample={requestExample}
        onExportJson={() => setExportKind('json')}
        onExportMarkdown={() => setExportKind('markdown')}
        onImport={requestImport}
      />

      <main className="workspace">
        <div className="workspace__document">
          <ClaimSection
            title="Definitions"
            list="definitions"
            claims={state.doc.definitions}
            showFormulas={state.showFormulas}
            readings={analysis.readings}
            duplicates={analysis.duplicates}
            labels={labels}
            patterns={patterns}
            vocabulary={state.vocabulary}
            onUpdate={(id, patch) => dispatch({ type: 'update-claim', list: 'definitions', id, patch })}
            onRemove={(id) => dispatch({ type: 'remove-claim', list: 'definitions', id })}
            onMove={(id, direction) => dispatch({ type: 'move-claim', list: 'definitions', id, direction })}
            onChangeWording={changeWording}
            onAdd={() => openComposer('definitions')}
            addLabel="Add a definition"
            emptyHint="Optional. A definition fixes what a word means — “a thing is a monarchy exactly when it has a royal family” — rather than saying how the world is."
          />

          <ClaimSection
            title="Premises"
            list="premises"
            claims={state.doc.premises}
            showFormulas={state.showFormulas}
            readings={analysis.readings}
            duplicates={analysis.duplicates}
            labels={labels}
            patterns={patterns}
            vocabulary={state.vocabulary}
            onUpdate={(id, patch) => dispatch({ type: 'update-claim', list: 'premises', id, patch })}
            onRemove={(id) => dispatch({ type: 'remove-claim', list: 'premises', id })}
            onMove={(id, direction) => dispatch({ type: 'move-claim', list: 'premises', id, direction })}
            onChangeWording={changeWording}
            onTransfer={(id) => transfer('premises', id)}
            onAdd={() => openComposer('premises')}
            addLabel="Add a premise"
            emptyHint="Most arguments start with one. A conclusion can still be checked against nothing."
          />

          <ClaimSection
            title="Conclusions"
            list="conclusions"
            claims={state.doc.conclusions}
            showFormulas={state.showFormulas}
            readings={analysis.readings}
            duplicates={analysis.duplicates}
            labels={labels}
            badges={badges}
            focusedId={focusedId}
            patterns={patterns}
            vocabulary={state.vocabulary}
            onUpdate={(id, patch) => dispatch({ type: 'update-claim', list: 'conclusions', id, patch })}
            onRemove={(id) => dispatch({ type: 'remove-claim', list: 'conclusions', id })}
            onMove={(id, direction) => dispatch({ type: 'move-claim', list: 'conclusions', id, direction })}
            onChangeWording={changeWording}
            onTransfer={(id) => transfer('conclusions', id)}
            onDetails={focusDetails}
            onAdd={() => openComposer('conclusions')}
            addLabel="Add a conclusion"
            emptyHint="Add the sentence you want to test against the premises. You can add several."
          />
        </div>

        <aside className="rail" aria-label="What the checker found" ref={railRef} tabIndex={-1}>
          <ConclusionRail
            analysis={analysis}
            doc={state.doc}
            vocabulary={state.vocabulary}
            focusedId={focusedId}
            onFocus={setFocusedId}
            onCheck={check}
            onAddConclusion={() => openComposer('conclusions')}
            assumptions={assumptions}
            onAddAssumption={addSuggestion}
            onAddAssumptionPair={addSuggestionPair}
          />
          <Legend />
          {checked && focused && (
            <p className="visually-hidden" role="status">
              {`Conclusion ${labels[focused.claim.id] ?? ''}: ${STATUS_TEXT[focused.check.status]}.`}
            </p>
          )}
        </aside>
      </main>

      <Composer
        open={overlay === 'composer'}
        target={addTarget}
        vocabulary={state.vocabulary}
        customPatterns={state.customPatterns}
        onClose={() => setOverlay('none')}
        onAdd={addPayload}
      />

      <VocabularyPanel
        open={overlay === 'words'}
        vocabulary={state.vocabulary}
        customPatterns={state.customPatterns}
        onClose={() => setOverlay('none')}
        onUpsertWord={(word) => dispatch({ type: 'upsert-word', word })}
        onRemoveWord={(symbol) => dispatch({ type: 'remove-word', symbol })}
        onUpsertThing={(thing) => dispatch({ type: 'upsert-thing', thing })}
        onRemoveThing={(symbol) => dispatch({ type: 'remove-thing', symbol })}
        onAddPattern={(pattern) => dispatch({ type: 'add-pattern', pattern })}
        onRemovePattern={(id) => dispatch({ type: 'remove-pattern', id })}
      />

      <HelpDrawer open={overlay === 'help'} onClose={() => setOverlay('none')} />

      {exportKind && (
        <ExportDialog
          open
          title={exportKind === 'json' ? 'Save a copy' : 'Markdown copy'}
          filename={`${safeName(state.doc.title)}.${exportKind === 'json' ? 'json' : 'md'}`}
          mime={exportKind === 'json' ? 'application/json' : 'text/markdown'}
          content={exportKind === 'json' ? jsonText() : markdownText()}
          onClose={() => setExportKind(null)}
        />
      )}

      {pendingCopy && (
        <ConfirmDialog
          open
          title={pendingCopy.title}
          body={pendingCopy.body}
          confirmLabel={pendingCopy.confirm}
          onConfirm={confirmPending}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}
