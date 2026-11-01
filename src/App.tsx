import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { Formula } from './logic/ast';
import { describeSentence } from './logic/describe';
import type { Pattern } from './surface/patterns';
import { matchSurface } from './surface/match';
import { ClaimList } from './ui/ClaimList';
import { Toolbar } from './ui/Toolbar';
import { VerdictPanel } from './ui/VerdictPanel';
import { CountermodelView } from './ui/CountermodelView';
import { AssumptionCards } from './ui/AssumptionCards';
import { Legend } from './ui/Legend';
import { analyze } from './state/analysis';
import { materialize, newClaim } from './state/argument';
import type { Claim } from './state/argument';
import { initialState, reducer } from './state/reducer';
import { saveState } from './state/storage';
import { SEED_PATTERNS } from './surface/patterns';
import { formulaText, phraseBook } from './state/vocabulary';

function download(filename: string, text: string, type: string): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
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
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const check = (): void => {
    setChecked(true);
    railRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
    download(`${safeName(state.doc.title)}.md`, lines.join('\n'), 'text/markdown');
  };

  const importJson = async (file: File): Promise<void> => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        doc?: { claims?: unknown };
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

  const status: 'none' | 'valid' | 'invalid' | 'unknown' | 'warn' = !analysis.verdict
    ? 'none'
    : analysis.verdict.status === 'inconsistent'
      ? 'warn'
      : analysis.verdict.status;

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
        onVocabulary={() => undefined}
        onHelp={() => undefined}
        onExample={(id) => dispatch({ type: 'load-example', id })}
        onExportJson={exportJson}
        onExportMarkdown={exportMarkdown}
        onImport={(file) => void importJson(file)}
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
            onAdd={() => undefined}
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
    </div>
  );
}
