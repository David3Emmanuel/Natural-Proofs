import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { Formula } from './logic/ast';
import { describeSentence } from './logic/describe';
import type { Pattern } from './surface/patterns';
import { matchSurface } from './surface/match';
import type { AddPayload } from './ui/Composer';
import { Composer } from './ui/Composer';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { ClaimList } from './ui/ClaimList';
import { Toolbar } from './ui/Toolbar';
import { VerdictPanel } from './ui/VerdictPanel';
import { CountermodelView } from './ui/CountermodelView';
import { AssumptionCards } from './ui/AssumptionCards';
import { Legend } from './ui/Legend';
import { HelpDrawer } from './ui/HelpDrawer';
import { VocabularyPanel } from './ui/VocabularyPanel';
import { analyze } from './state/analysis';
import { materialize, newClaim } from './state/argument';
import type { Claim } from './state/argument';
import { initialState, reducer } from './state/reducer';
import { saveState } from './state/storage';
import { SEED_PATTERNS } from './surface/patterns';
import { formulaText, phraseBook } from './state/vocabulary';

type Overlay = 'none' | 'composer' | 'words' | 'help';

/** An action that would replace the document, waiting for confirmation. */
type PendingAction =
  | { kind: 'example'; id: string }
  | { kind: 'import'; file: File }
  | { kind: 'new' };

function download(filename: string, text: string, type: string): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  // Some browsers ignore a click on a detached anchor, and revoking the URL in
  // the same tick can cancel the download. Attach it, click, then revoke later.
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeName(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'argument';
}

export default function App() {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);
  const [analysisInput, setAnalysisInput] = useState(state);
  const [overlay, setOverlay] = useState<Overlay>('none');
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [checked, setChecked] = useState(false);
  const railRef = useRef<HTMLElement>(null);

  // Checking an argument runs a search for counterexamples plus a batch of
  // candidate premises. That is fast, but not free, so it waits for a pause in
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
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        check();
      }
      if (event.key === 'Escape') {
        setOverlay('none');
        setPending(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const check = (): void => {
    setChecked(true);
    railRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const addPayload = (payload: AddPayload): void => {
    for (const word of payload.newWords) dispatch({ type: 'upsert-word', word });
    for (const thing of payload.newThings) dispatch({ type: 'upsert-thing', thing });
    dispatch({ type: 'add-claim', claim: payload.claim });
    setOverlay('none');
  };

  const changeWording = (id: string, pattern: Pattern): void => {
    const claim = state.doc.claims.find((item) => item.id === id);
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
      id,
      patch: { text: result.text, formula: result.formula, sentence: next },
    });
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
    dispatch({ type: 'add-claim', claim: claimForFormula(formula) });
    setChecked(true);
  };

  const addSuggestionPair = (first: Formula, second: Formula): void => {
    dispatch({
      type: 'add-claims',
      claims: [claimForFormula(first), claimForFormula(second)],
    });
    setChecked(true);
  };

  const exportJson = (): void => {
    download(
      `${safeName(state.doc.title)}.json`,
      JSON.stringify(
        {
          version: 2,
          doc: state.doc,
          vocabulary: state.vocabulary,
          customPatterns: state.customPatterns,
          showFormulas: state.showFormulas,
        },
        null,
        2,
      ),
      'application/json',
    );
  };

  const exportMarkdown = (): void => {
    const lines = [`# ${state.doc.title}`, ''];
    state.doc.claims.forEach((claim, index) => {
      const marker = claim.id === state.doc.conclusionId ? '∴' : `${index + 1}.`;
      lines.push(`${marker} ${claim.text}`);
      if (claim.formula) lines.push('', `   \`${formulaText(claim.formula, state.vocabulary)}\``, '');
    });
    const verdict = analysis.verdict;
    if (verdict) {
      const words = {
        valid: 'It follows.',
        invalid: 'It does not follow.',
        inconsistent: 'The premises cannot all be true.',
        unknown: 'The checker could not settle it.',
      } as const;
      lines.push('', `**${words[verdict.status]}**`);
    }
    download(`${safeName(state.doc.title)}.md`, lines.join('\n'), 'text/markdown');
  };

  const importJson = async (file: File): Promise<void> => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        doc?: { claims?: unknown; title?: unknown; conclusionId?: unknown };
        vocabulary?: { words?: unknown; constants?: unknown };
        customPatterns?: unknown;
        showFormulas?: unknown;
      };
      if (!parsed.doc || !Array.isArray((parsed.doc as { claims?: unknown }).claims)) return;
      dispatch({
        type: 'load-state',
        state: {
          doc: parsed.doc as never,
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
        doc: { title: 'A new argument', claims: [], conclusionId: null },
        vocabulary: { words: {}, constants: {} },
        customPatterns: state.customPatterns,
        showFormulas: state.showFormulas,
      },
    });
    setOverlay('none');
  };

  const requestExample = (id: string): void => {
    if (state.doc.claims.length === 0) {
      dispatch({ type: 'load-example', id });
      return;
    }
    setPending({ kind: 'example', id });
  };

  const requestImport = (file: File): void => {
    if (state.doc.claims.length === 0) {
      void importJson(file);
      return;
    }
    setPending({ kind: 'import', file });
  };

  const requestNew = (): void => {
    if (state.doc.claims.length === 0) {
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

  const status: 'none' | 'valid' | 'invalid' | 'unknown' | 'warn' | 'setup' =
    state.doc.claims.length === 0
      ? 'none'
      : !analysis.verdict
        ? 'setup'
        : analysis.verdict.status === 'inconsistent'
          ? 'warn'
          : analysis.verdict.status;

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

  const verdict = analysis.verdict;
  const showModels = verdict?.status === 'invalid';

  return (
    <div className="app">
      <Toolbar
        title={state.doc.title}
        status={status}
        showFormulas={state.showFormulas}
        onTitle={(title) => dispatch({ type: 'title', title })}
        onToggleFormulas={() => dispatch({ type: 'toggle-formulas' })}
        onCheck={check}
        onVocabulary={() => setOverlay('words')}
        onHelp={() => setOverlay('help')}
        onNew={requestNew}
        onExample={requestExample}
        onExportJson={exportJson}
        onExportMarkdown={exportMarkdown}
        onImport={requestImport}
      />

      <main className="workspace">
        <div className="workspace__document">
          <ClaimList
            claims={state.doc.claims}
            conclusionId={state.doc.conclusionId}
            showFormulas={state.showFormulas}
            readings={analysis.readings}
            duplicates={analysis.duplicates}
            patterns={patterns}
            vocabulary={state.vocabulary}
            onUpdate={(id, patch) => dispatch({ type: 'update-claim', id, patch })}
            onRemove={(id) => dispatch({ type: 'remove-claim', id })}
            onSetConclusion={(id) => dispatch({ type: 'set-conclusion', id })}
            onMove={(id, direction) => dispatch({ type: 'move-claim', id, direction })}
            onChangeWording={changeWording}
            onAdd={() => setOverlay('composer')}
          />
        </div>

        <aside className="rail" aria-label="What the checker found" ref={railRef} tabIndex={-1}>
          <VerdictPanel analysis={analysis} onCheck={check} />
          {showModels && verdict && verdict.status === 'invalid' && (
            <CountermodelView
              models={verdict.models}
              vocabulary={state.vocabulary}
              claims={state.doc.claims}
              conclusionId={state.doc.conclusionId}
            />
          )}
          {analysis.assumptions &&
            (analysis.assumptions.singles.length > 0 ||
              analysis.assumptions.pairs.length > 0 ||
              analysis.assumptions.contradictions.length > 0) && (
              <AssumptionCards
                assumptions={analysis.assumptions}
                vocabulary={state.vocabulary}
                onAdd={addSuggestion}
                onAddBoth={addSuggestionPair}
              />
            )}
          <Legend />
          {checked && verdict && (
            <p className="visually-hidden" role="status">
              {verdict.status === 'valid'
                ? 'It follows.'
                : verdict.status === 'invalid'
                  ? 'It does not follow.'
                  : verdict.status === 'inconsistent'
                    ? 'The premises cannot all be true.'
                    : 'The checker could not settle it.'}
            </p>
          )}
        </aside>
      </main>

      <Composer
        open={overlay === 'composer'}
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
