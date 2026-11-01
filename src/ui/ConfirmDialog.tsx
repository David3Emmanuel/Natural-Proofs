interface ConfirmDialogProps {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm(): void;
  onCancel(): void;
}

/** A small prompt for actions that would replace the current argument. */
export function ConfirmDialog({ open, title, body, confirmLabel, onConfirm, onCancel }: ConfirmDialogProps) {
  if (!open) return null;
  return (
    <div
      className="overlay"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className="sheet sheet--confirm">
        <header className="sheet__head">
          <h2>{title}</h2>
        </header>
        <div className="sheet__body">
          <p className="hint">{body}</p>
        </div>
        <footer className="sheet__foot">
          <button type="button" className="link" onClick={onCancel}>
            Keep this one
          </button>
          <button type="button" className="button button--primary" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </footer>
      </div>
    </div>
  );
}
