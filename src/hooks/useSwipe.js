import { useEffect, useRef } from 'react';
import { haptic } from '../lib/haptics';

const EDGE = 32; // Leaves room for the drawer's edge swipe.
const MIN_DISTANCE = 60;
const MAX_DURATION = 600;

/** Returns 'left' | 'right' | null for a finished touch gesture. */
export function classifySwipe(dx, dy, ms) {
  if (ms > MAX_DURATION || Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * 2) return null;
  return dx < 0 ? 'left' : 'right';
}

export function useHorizontalSwipe(ref, { enabled = true, ignore = '', onLeft, onRight }) {
  const handlers = useRef({});
  handlers.current = { onLeft, onRight };

  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return undefined;
    let start = null;
    const onStart = (e) => {
      start = null;
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      if (t.clientX < EDGE) return;
      if (ignore && e.target.closest?.(ignore)) return;
      start = { x: t.clientX, y: t.clientY, at: Date.now() };
    };
    const onMove = (e) => {
      if (e.touches.length !== 1) start = null;
    };
    const onEnd = (e) => {
      if (!start) return;
      const t = e.changedTouches[0];
      const dir = classifySwipe(t.clientX - start.x, t.clientY - start.y, Date.now() - start.at);
      start = null;
      if (!dir || el.querySelector('.is-dragging') || document.querySelector('.task-actions-dropdown-menu')) return;
      haptic.tap();
      if (dir === 'left') handlers.current.onLeft?.();
      else handlers.current.onRight?.();
    };
    const onCancel = () => { start = null; };
    el.addEventListener('touchstart', onStart, { passive: true, capture: true });
    el.addEventListener('touchmove', onMove, { passive: true, capture: true });
    el.addEventListener('touchend', onEnd, { passive: true, capture: true });
    el.addEventListener('touchcancel', onCancel, { passive: true, capture: true });
    return () => {
      el.removeEventListener('touchstart', onStart, { capture: true });
      el.removeEventListener('touchmove', onMove, { capture: true });
      el.removeEventListener('touchend', onEnd, { capture: true });
      el.removeEventListener('touchcancel', onCancel, { capture: true });
    };
  }, [ref, enabled, ignore]);
}

const NO_DRAG = 'input, textarea, select, [contenteditable="true"], [role="slider"], [class*="slider"], [class*="picker"], [class*="duration"], [class*="wheel"]';

function scrolledAncestor(target, root) {
  for (let el = target; el; el = el.parentElement) {
    if (el.scrollTop > 0) return true;
    if (el === root) break;
  }
  return false;
}

/** Drag a sheet downward to dismiss it. */
export function useSwipeDismiss(ref, { enabled = true, onDismiss }) {
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return undefined;
    let g = null;
    const reset = () => {
      el.style.transition = 'transform 180ms ease-out';
      el.style.transform = '';
    };
    const onStart = (e) => {
      g = null;
      if (e.touches.length !== 1) return;
      const target = e.target;
      if (!el.contains(target)) return;
      const onHandle = Boolean(target.closest?.('.sheet-grabber'));
      if (!onHandle && (target.closest?.(NO_DRAG) || scrolledAncestor(target, el))) return;
      const t = e.touches[0];
      g = { x: t.clientX, y: t.clientY, at: Date.now(), dy: 0, active: false };
    };
    const onMove = (e) => {
      if (!g) return;
      const t = e.touches[0];
      const dx = t.clientX - g.x;
      const dy = t.clientY - g.y;
      if (!g.active) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (dy <= 0 || Math.abs(dx) > dy || e.defaultPrevented) { g = null; return; }
        g.active = true;
        el.style.transition = 'none';
        el.style.animation = 'none';
      }
      if (e.cancelable) e.preventDefault();
      g.dy = Math.max(0, dy);
      el.style.transform = `translateY(${g.dy}px)`;
    };
    const onEnd = () => {
      if (!g?.active) { g = null; return; }
      const { dy, at } = g;
      g = null;
      const fast = dy > 40 && dy / Math.max(1, Date.now() - at) > 0.6;
      if (dy > Math.min(120, el.offsetHeight * 0.3) || fast) {
        haptic.tap();
        dismiss.current?.();
        // Clear the offset in case the sheet stays mounted.
        window.setTimeout(() => {
          el.style.transition = '';
          el.style.transform = '';
          el.style.animation = '';
        }, 250);
      } else {
        reset();
      }
    };
    const onCancel = () => {
      if (g?.active) reset();
      g = null;
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onCancel);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onCancel);
    };
  }, [ref, enabled]);
}
