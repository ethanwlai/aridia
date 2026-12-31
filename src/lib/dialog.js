// Promise-based replacements for window.alert and window.confirm.
let queue = [];
const listeners = new Set();
let nextId = 1;

function emit() {
  listeners.forEach((listener) => listener());
}

export function subscribeDialogs(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function currentDialog() {
  return queue[0] || null;
}

function open(options) {
  return new Promise((resolve) => {
    const id = nextId++;
    const close = (result) => {
      if (!queue.some((d) => d.id === id)) return;
      queue = queue.filter((d) => d.id !== id);
      emit();
      resolve(result);
    };
    queue = [...queue, { id, close, ...options }];
    emit();
  });
}

export function showAlert(message, { title = '', confirmLabel = 'OK' } = {}) {
  return open({ kind: 'alert', title, message, confirmLabel }).then(() => undefined);
}

export function showConfirm(message, { title = '', confirmLabel = 'Confirm', cancelLabel = 'Cancel', destructive = false } = {}) {
  return open({ kind: 'confirm', title, message, confirmLabel, cancelLabel, destructive });
}
