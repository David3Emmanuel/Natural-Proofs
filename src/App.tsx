import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { Pattern } from './surface/patterns';
import { ClaimList } from './ui/ClaimList';
import { Toolbar } from './ui/Toolbar';
import { VerdictPanel } from './ui/VerdictPanel';
import { Legend } from './ui/Legend';
import { analyze } from './state/analysis';
import { materialize } from './state/argument';
import { initialState, reducer } from './state/reducer';
import { saveState } from './state/storage';
import { SEED_PATTERNS } from './surface/patterns';
import { formulaText } from './state/vocabulary';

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
