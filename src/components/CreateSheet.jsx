import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSwipeDismiss } from '../hooks/useSwipe';
import './CreateSheet.css';

function sheetMaxHeight(peek) {
  const height = window.visualViewport?.height ?? window.innerHeight;
  if (peek) return `${Math.max(180, Math.round(height * 0.5))}px`;
  return `${Math.max(180, height - 24)}px`;
}

function viewportBox() {
  const viewport = window.visualViewport;
  return {
    width: viewport?.width ?? window.innerWidth,
    height: viewport?.height ?? window.innerHeight,
    offsetTop: viewport?.offsetTop ?? 0,
    offsetLeft: viewport?.offsetLeft ?? 0,
  };
}

const PEEK_FADE_MS = 180;
const CARD_LAYOUT_WIDTH = 430;
const COMPACT_CARD_LAYOUT_WIDTH = 400;
const CENTER_SCALE_CAP = 0.92;

export default function CreateSheet({ open, onClose, children, peek = false, centered = false }) {
  const sheetRef = useRef(null);
  const sizerRef = useRef(null);
  const scaleRef = useRef(null);
  const overlayRef = useRef(null);
  const contentRef = useRef(null);
  const shownRef = useRef(open);
  const [phase, setPhase] = useState(open ? 'open' : 'closed');
  const [sheetMax, setSheetMax] = useState(() => (peek ? sheetMaxHeight(true) : '90dvh'));

  if (children) contentRef.current = children;

  const visible = peek ? (open || phase !== 'closed') : open;

  useEffect(() => {
    if (!open) return undefined;

    const update = () => setSheetMax(sheetMaxHeight(peek));

    update();
    window.visualViewport?.addEventListener('resize', update);
    window.addEventListener('resize', update);

    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
      }
    };
    document.addEventListener('keydown', onKey);
    if (!peek) document.body.classList.add('create-sheet-open');

    const root = sheetRef.current;
    const previouslyFocused = document.activeElement;
    const focusable = () => (root
      ? [...root.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      : []);
    const focusTimer = window.requestAnimationFrame(() => {
      const first = focusable()[0];
      if (first instanceof HTMLElement) first.focus();
    });
    const onTab = (event) => {
      if (event.key !== 'Tab' || !root) return;
      const items = focusable();
      if (!items.length) return;
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    };
    root?.addEventListener('keydown', onTab);

    return () => {
      window.visualViewport?.removeEventListener('resize', update);
      window.removeEventListener('resize', update);
      document.removeEventListener('keydown', onKey);
      root?.removeEventListener('keydown', onTab);
      window.cancelAnimationFrame(focusTimer);
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
      if (!peek) document.body.classList.remove('create-sheet-open');
    };
  }, [open, onClose, peek]);

  useEffect(() => {
    if (!peek) return undefined;
    if (open) {
      shownRef.current = true;
      setPhase('open');
      return undefined;
    }
    if (!shownRef.current) return undefined;
    setPhase('closing');
    const id = window.setTimeout(() => {
      shownRef.current = false;
      contentRef.current = null;
      setPhase('closed');
    }, PEEK_FADE_MS);
    return () => window.clearTimeout(id);
  }, [open, peek]);

  useEffect(() => {
    if (!peek || !visible) return undefined;
    document.body.classList.add('create-sheet-open');
    return () => document.body.classList.remove('create-sheet-open');
  }, [peek, visible]);

  useLayoutEffect(() => {
    if (!open || !peek) return;
    const sheet = sheetRef.current;
    if (!sheet) return;
    const title = sheet.querySelector('.taskform-day-title-text')?.textContent?.trim() || '';
    if (!title.startsWith('Event')) return;
    sheet.style.height = 'auto';
    const max = Number.parseFloat(sheetMax);
    const next = Number.isFinite(max) ? Math.min(sheet.scrollHeight, max) : sheet.scrollHeight;
    sheet.style.height = `${next}px`;
  }, [open, peek, sheetMax, children]);

  useLayoutEffect(() => {
    if (!open || !centered || peek) return undefined;
    const overlay = overlayRef.current;
    const sheet = sheetRef.current;
    const sizer = sizerRef.current;
    const scaleEl = scaleRef.current;
    if (!overlay || !sheet || !sizer || !scaleEl) return undefined;

    const fit = () => {
      const box = viewportBox();
      overlay.style.top = `${box.offsetTop}px`;
      overlay.style.left = `${box.offsetLeft}px`;
      overlay.style.width = `${box.width}px`;
      overlay.style.height = `${box.height}px`;
      overlay.style.right = 'auto';
      overlay.style.bottom = 'auto';

      const styles = getComputedStyle(overlay);
      const padX = (Number.parseFloat(styles.paddingLeft) || 0) + (Number.parseFloat(styles.paddingRight) || 0);
      const padY = (Number.parseFloat(styles.paddingTop) || 0) + (Number.parseFloat(styles.paddingBottom) || 0);
      const availableWidth = box.width - padX;
      const availableHeight = box.height - padY;
      if (availableWidth <= 0 || availableHeight <= 0) return;

      const compact = document.documentElement.classList.contains('layout-compact');
      const scaleCap = compact ? CENTER_SCALE_CAP : 1;
      const layoutWidth = compact ? COMPACT_CARD_LAYOUT_WIDTH : CARD_LAYOUT_WIDTH;
      const scale = Math.min(scaleCap, availableWidth / CARD_LAYOUT_WIDTH);

      scaleEl.style.width = `${layoutWidth}px`;
      scaleEl.style.transform = `scale(${scale})`;
      scaleEl.style.transformOrigin = 'top left';

      const area = scaleEl.querySelector('.task-desc-area');
      const card = scaleEl.querySelector('.task-creation-card');
      if (area) {
        if (compact) {
          const maxLayout = availableHeight / scale;
          area.rows = 1;
          area.style.height = 'auto';
          area.style.overflowY = 'hidden';
          if (card) {
            card.style.maxHeight = '';
            card.style.overflowY = '';
          }
          const contentHeight = area.scrollHeight;
          area.style.height = `${contentHeight}px`;
          const natural = scaleEl.scrollHeight;
          if (natural > maxLayout + 1) {
            const capped = Math.max(44, Math.floor(contentHeight - (natural - maxLayout)));
            area.style.height = `${capped}px`;
            area.style.overflowY = 'auto';
            if (card && scaleEl.scrollHeight > maxLayout + 1) {
              card.style.maxHeight = `${Math.floor(maxLayout)}px`;
              card.style.overflowY = 'auto';
            }
          }
        } else {
          area.rows = 2;
          area.style.height = '';
          area.style.overflowY = '';
          if (card) {
            card.style.maxHeight = '';
            card.style.overflowY = '';
          }
        }
      }

      const cardHeight = scaleEl.scrollHeight;
      if (cardHeight <= 0) return;
      const visualWidth = layoutWidth * scale;
      const visualHeight = cardHeight * scale;
      const fits = visualHeight <= availableHeight + 1;
      sizer.style.width = `${visualWidth}px`;
      sizer.style.height = `${visualHeight}px`;
      sizer.style.overflow = fits ? 'visible' : 'hidden';
      sheet.style.width = `${visualWidth}px`;
      sheet.style.height = `${fits ? visualHeight : availableHeight}px`;
      sheet.style.maxHeight = 'none';
      sheet.style.overflow = fits ? 'visible' : 'auto';
    };

    fit();
    const onDescriptionInput = (event) => {
      if (event.target?.classList?.contains('task-desc-area')) fit();
    };
    scaleEl.addEventListener('input', onDescriptionInput);
    scaleEl.addEventListener('aridia-desc-fit', fit);
    const observer = new ResizeObserver(fit);
    observer.observe(scaleEl);
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    window.addEventListener('resize', fit);

    return () => {
      observer.disconnect();
      scaleEl.removeEventListener('input', onDescriptionInput);
      scaleEl.removeEventListener('aridia-desc-fit', fit);
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      window.removeEventListener('resize', fit);
      const area = scaleEl.querySelector('.task-desc-area');
      const card = scaleEl.querySelector('.task-creation-card');
      if (area) {
        area.rows = 2;
        area.style.height = '';
        area.style.overflowY = '';
      }
      if (card) {
        card.style.maxHeight = '';
        card.style.overflowY = '';
      }
      overlay.style.top = '';
      overlay.style.left = '';
      overlay.style.width = '';
      overlay.style.height = '';
      overlay.style.right = '';
      overlay.style.bottom = '';
      sheet.style.width = '';
      sheet.style.height = '';
      sheet.style.maxHeight = '';
      sheet.style.overflow = '';
      sizer.style.width = '';
      sizer.style.height = '';
      sizer.style.overflow = '';
    };
  }, [open, centered, peek]);

  useSwipeDismiss(sheetRef, { enabled: open, onDismiss: onClose });

  if (!visible) return null;

  const useCenter = centered && !peek;
  const overlayClass = `create-sheet-overlay${peek ? ' is-peek' : ''}${useCenter ? ' is-centered' : ''}${peek && phase === 'closing' ? ' is-closing' : ''}`;
  const sheetClass = `create-sheet${peek ? ' is-peek' : ''}${useCenter ? ' is-centered' : ''}${peek && phase === 'closing' ? ' is-closing' : ''}`;
  const sheetBody = peek ? (open ? children : contentRef.current) : children;

  return createPortal(
    <div
      ref={overlayRef}
      className={overlayClass}
      onClick={() => {
        if (window.__aridiaSuppressCreateDismiss) {
          window.__aridiaSuppressCreateDismiss = false;
          return;
        }
        onClose?.();
      }}
      role="presentation"
    >
      <div
        ref={sheetRef}
        className={sheetClass}
        style={useCenter ? undefined : { maxHeight: sheetMax }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal={peek ? 'false' : 'true'}
        aria-label={peek ? 'New item' : 'Create or edit'}
      >
        {useCenter ? (
          <div ref={sizerRef} className="create-sheet-sizer">
            <div ref={scaleRef} className="create-sheet-scale">
              {sheetBody}
            </div>
          </div>
        ) : (
          <>
            {peek && <div className="sheet-grabber" aria-hidden="true" />}
            {sheetBody}
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
