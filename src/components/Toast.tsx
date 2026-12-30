interface UndoToastProps {
  message: string;
  onUndo: () => void;
  onDismiss: () => void;
}

export function UndoToast({ message, onUndo, onDismiss }: UndoToastProps) {
  return (
    <div className="toast-wrap" role="status" aria-live="polite">
      <div className="toast">
        <span className="toast-text" onClick={onDismiss}>
          {message}
        </span>
        <button type="button" className="toast-undo-btn" onClick={onUndo}>
          Отменить
        </button>
      </div>
    </div>
  );
}
