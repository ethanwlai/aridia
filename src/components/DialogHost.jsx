import { useEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { currentDialog, subscribeDialogs } from '../lib/dialog';

const stop = (event) => event.stopPropagation();

export default function DialogHost() {
  const dialog = useSyncExternalStore(subscribeDialogs, currentDialog);
  const confirmRef = useRef(null);
  const boxRef = useRef(null);
  const openedAt = useRef(0);
  // Menus that act on mousedown can release that same click onto the dialog.
  const choose = (result) => {
    if (Date.now() - openedAt.current < 350) return;
    dialog.close(result);
  };

  useEffect(() => {
    if (!dialog) return undefined;
    const previous = document.activeElement;
    openedAt.current = Date.now();
    confirmRef.current?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        dialog.close(false);
      } else if (event.key === 'Tab') {
        const buttons = [...boxRef.current.querySelectorAll('button')];
        const index = buttons.indexOf(document.activeElement);
        const next = (index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
        event.preventDefault();
        buttons[next].focus();
      }
    };
    // Keep outside-click handlers underneath from closing the form that asked.
    const shield = (event) => {
      if (event.target instanceof Element && event.target.closest('.app-dialog-overlay')) event.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    const shielded = ['mousedown', 'pointerdown', 'touchstart'];
    shielded.forEach((type) => window.addEventListener(type, shield, true));
    return () => {
      window.removeEventListener('keydown', onKey, true);
      shielded.forEach((type) => window.removeEventListener(type, shield, true));
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [dialog]);

  if (!dialog) return null;
  return createPortal(
    <div className="app-dialog-overlay" onClick={stop} onPointerDown={stop} onMouseUp={stop} onPointerUp={stop}>
      <div
        ref={boxRef}
        className="app-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={dialog.title ? 'app-dialog-title' : 'app-dialog-message'}
        aria-describedby="app-dialog-message"
      >
        {dialog.title && <h2 id="app-dialog-title">{dialog.title}</h2>}
        <p id="app-dialog-message">{dialog.message}</p>
        <div className="app-dialog-actions">
          {dialog.kind === 'confirm' && (
            <button type="button" className="app-dialog-cancel" onClick={() => choose(false)}>
              {dialog.cancelLabel}
            </button>
          )}
          <button
            ref={confirmRef}
            type="button"
            className={`app-dialog-confirm${dialog.destructive ? ' is-destructive' : ''}`}
            onClick={() => choose(true)}
          >
            {dialog.confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
