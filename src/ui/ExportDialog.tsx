import { useEffect, useRef, useState } from 'react';
import { downloadFile } from './download';

interface ExportDialogProps {
  open: boolean;
  title: string;
  filename: string;
  content: string;
  mime: string;
  onClose(): void;
}

/**
 * Shows the exported text instead of only offering a file. Embedded browsers
 * often block downloads, and a panel you can copy from works everywhere.
 */
export function ExportDialog({ open, title, filename, content, mime, onClose }: ExportDialogProps) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) setStatus('idle');
  }, [open]);

  if (!open) return null;

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(content);
      setStatus('copied');
    } catch {
      setStatus('manual');
      areaRef.current?.focus();
      areaRef.current?.select();
    }
  };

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
      <div className="sheet sheet--wide">
        <header className="sheet__head">
          <h2>{title}</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <div className="sheet__body">
          <p className="hint">
            Copy this into a file. Downloading works only in browsers that allow downloads.
          </p>
          <p className="hint hint--quiet">
            <span className="mono">{filename}</span>
          </p>
          <textarea
            ref={areaRef}
            className="mono-input export__text"
            value={content}
            readOnly
            rows={14}
            spellCheck={false}
            aria-label={`${title} text`}
          />
          {status !== 'idle' && (
            <p className="hint" role="status">
              {status === 'copied'
                ? 'Copied to the clipboard.'
                : 'The text is selected — press Ctrl+C, or Cmd+C, to copy it.'}
            </p>
          )}
        </div>
        <footer className="sheet__foot">
          <button type="button" className="link" onClick={onClose}>
            Close
          </button>
          <span className="row">
            <button
              type="button"
              className="button button--ghost"
              onClick={() => downloadFile(filename, content, mime)}
            >
              Download file
            </button>
            <button type="button" className="button button--primary" onClick={() => void copy()}>
              Copy
            </button>
          </span>
        </footer>
      </div>
    </div>
  );
}
