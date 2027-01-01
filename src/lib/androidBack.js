import { currentDialog } from './dialog';

const handlers = [];

export function registerBackHandler(handler) {
  handlers.push(handler);
  return () => {
    const index = handlers.lastIndexOf(handler);
    if (index >= 0) handlers.splice(index, 1);
  };
}

function closeOpenOverlay() {
  const overlay = document.querySelector('.create-sheet-overlay, .day-detail-panel--sheet, .custom-time-picker-modal, .aridia-datepicker-popper');
  if (!overlay) return false;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  return true;
}

/** Handles one Android back press. Returns true when the app should stay open. */
export function handleAndroidBack() {
  const dialog = currentDialog();
  if (dialog) {
    dialog.close(false);
    return true;
  }
  if (closeOpenOverlay()) return true;
  for (let i = handlers.length - 1; i >= 0; i -= 1) {
    if (handlers[i]()) return true;
  }
  if (window.location.pathname !== '/') {
    window.history.back();
    return true;
  }
  return false;
}
