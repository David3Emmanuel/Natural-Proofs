import type { ChangeEvent } from 'react';
import { EXAMPLES } from '../state/examples';

interface ToolbarProps {
  title: string;
  status: 'none' | 'valid' | 'invalid' | 'unknown' | 'warn' | 'setup';
  showFormulas: boolean;
  onTitle(value: string): void;
  onToggleFormulas(): void;
  onCheck(): void;
  onVocabulary(): void;
  onHelp(): void;
  onNew(): void;
  onExample(id: string): void;
  onExportJson(): void;
  onExportMarkdown(): void;
  onImport(file: File): void;
}

const STATUS_LABEL: Record<ToolbarProps['status'], string> = {
  none: 'not checked',
  valid: 'follows',
  invalid: 'does not follow',
  unknown: 'undetermined',
  warn: 'premises conflict',
  setup: 'needs attention',
};

export function Toolbar({
  title,
  status,
  showFormulas,
  onTitle,
  onToggleFormulas,
  onCheck,
  onVocabulary,
  onHelp,
  onNew,
  onExample,
  onExportJson,
  onExportMarkdown,
  onImport,
}: ToolbarProps) {
  const handleFile = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    if (file) onImport(file);
    event.target.value = '';
  };

  return (
    <header className="toolbar">
      <div className="toolbar__brand">
        <span className="toolbar__name">Natural Proofs</span>
        <span className={`status status--${status}`}>{STATUS_LABEL[status]}</span>
      </div>

      <label className="toolbar__title">
        <span className="visually-hidden">Title of this argument</span>
        <input value={title} onChange={(event) => onTitle(event.target.value)} placeholder="An argument" />
      </label>

      <nav className="toolbar__actions" aria-label="Actions">
        <button type="button" className="button button--primary" onClick={onCheck}>
          Check
        </button>
        <button type="button" className="button button--ghost" onClick={onNew}>
          New
        </button>
        <select
          className="toolbar__examples"
          aria-label="Open an example"
          value=""
          onChange={(event) => {
            if (event.target.value) onExample(event.target.value);
          }}
        >
          <option value="">Examples…</option>
          {EXAMPLES.map((example) => (
            <option key={example.id} value={example.id}>
              {example.name}
            </option>
          ))}
        </select>
        <button type="button" className="button button--ghost" onClick={onVocabulary}>
          Words
        </button>
        <label className="checkline">
          <input type="checkbox" checked={showFormulas} onChange={onToggleFormulas} />
          show formulas
        </label>
        <span className="toolbar__menu">
          <button type="button" className="button button--ghost" onClick={onExportJson}>
            Save
          </button>
          <label className="button button--ghost file-button">
            Open
            <input type="file" accept="application/json,.json" onChange={handleFile} />
          </label>
          <button type="button" className="link" onClick={onExportMarkdown}>
            markdown
          </button>
        </span>
        <button type="button" className="button button--ghost" onClick={onHelp}>
          How it works
        </button>
      </nav>
    </header>
  );
}
