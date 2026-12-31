const WEEK_BLOCK_SELECTOR = '.calendar-time-block';
const TEXT_BUTTON_GAP = 4;

const CONTROL_SELECTORS = [
  '.task-action-buttons-inline .task-edit-btn',
  '.task-action-buttons-inline .task-complete-btn',
  '.task-action-buttons-inline .task-delete-btn',
  '.task-action-buttons-inline .task-actions-dropdown-trigger',
  '.task-action-buttons-long .task-edit-btn',
  '.task-action-buttons-long .task-complete-btn',
  '.task-action-buttons-long .task-delete-btn',
  '.task-actions-dropdown-trigger',
].join(', ');

function isLegacyHiddenControl(el) {
  const legacy = el.closest('.task-action-buttons');
  if (!legacy) return false;
  return !legacy.classList.contains('task-action-buttons-inline')
    && !legacy.classList.contains('task-action-buttons-long');
}

function rectsOverlapVertically(a, b) {
  return a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
}

export function collectBlockActionControls(block) {
  if (!block) return [];
  const hovering = typeof block.matches === 'function' && block.matches(':hover');
  const nodes = [...block.querySelectorAll(CONTROL_SELECTORS)];
  const seen = new Set();
  const out = [];
  for (const el of nodes) {
    if (seen.has(el) || isLegacyHiddenControl(el)) continue;
    seen.add(el);
    if (!hovering && !el.classList.contains('selected')) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    out.push(el);
  }
  return out;
}

/**
 * Leftover width for a text line before overlapping action controls.
 * Returns null when nothing overlaps (caller should leave the line unconstrained).
 */
function widthBeforeControls(textEl, controlRects) {
  if (!textEl) return null;
  const textRect = textEl.getBoundingClientRect();
  let leftmost = Infinity;
  for (const r of controlRects) {
    if (rectsOverlapVertically(textRect, r) && r.left < leftmost) {
      leftmost = r.left;
    }
  }
  if (!Number.isFinite(leftmost)) return null;
  return Math.max(0, leftmost - textRect.left - TEXT_BUTTON_GAP);
}

export function availableTextWidth(textEl, block) {
  if (!textEl || !block) return null;
  const controls = collectBlockActionControls(block);
  if (!controls.length) return null;
  return widthBeforeControls(textEl, controls.map((el) => el.getBoundingClientRect()));
}

/** Measure leftover width for several text nodes with one control pass. */
export function availableTextWidths(block, textEls = []) {
  if (!block) return textEls.map(() => null);
  const controls = collectBlockActionControls(block);
  if (!controls.length) return textEls.map(() => null);
  const controlRects = controls.map((el) => el.getBoundingClientRect());
  return textEls.map((textEl) => widthBeforeControls(textEl, controlRects));
}

const resizeSubscribers = new Set();
let resizeListening = false;

function notifyResizeSubscribers() {
  for (const fn of resizeSubscribers) fn();
}

/** One window resize listener shared by every block label. */
export function subscribeWindowResize(fn) {
  resizeSubscribers.add(fn);
  if (!resizeListening && typeof window !== 'undefined') {
    window.addEventListener('resize', notifyResizeSubscribers);
    resizeListening = true;
  }
  return () => {
    resizeSubscribers.delete(fn);
    if (resizeSubscribers.size === 0 && resizeListening && typeof window !== 'undefined') {
      window.removeEventListener('resize', notifyResizeSubscribers);
      resizeListening = false;
    }
  };
}

export function findWeekBlock(el) {
  return el?.closest?.(WEEK_BLOCK_SELECTOR) ?? null;
}

const resizeTargets = new Map();
let sharedResizeObserver = null;

function ensureSharedResizeObserver() {
  if (sharedResizeObserver || typeof ResizeObserver === 'undefined') return sharedResizeObserver;
  sharedResizeObserver = new ResizeObserver((entries) => {
    const seen = new Set();
    for (const entry of entries) {
      const callbacks = resizeTargets.get(entry.target);
      if (!callbacks) continue;
      for (const cb of callbacks) {
        if (seen.has(cb)) continue;
        seen.add(cb);
        cb();
      }
    }
  });
  return sharedResizeObserver;
}

/** Observe element resizes through one shared ResizeObserver. */
export function observeSharedResize(elements, callback) {
  const observer = ensureSharedResizeObserver();
  if (!observer) return () => {};
  const unique = [...new Set(elements.filter(Boolean))];
  for (const el of unique) {
    let callbacks = resizeTargets.get(el);
    if (!callbacks) {
      callbacks = new Set();
      resizeTargets.set(el, callbacks);
      observer.observe(el);
    }
    callbacks.add(callback);
  }
  return () => {
    for (const el of unique) {
      const callbacks = resizeTargets.get(el);
      if (!callbacks) continue;
      callbacks.delete(callback);
      if (callbacks.size === 0) {
        resizeTargets.delete(el);
        observer.unobserve(el);
      }
    }
  };
}
