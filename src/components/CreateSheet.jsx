import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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

    return () => {
      window.visualViewport?.removeEventListener('resize', update);
      window.removeEventListener('resize', update);
      document.removeEventListener('keydown', onKey);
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
      const cardHeight = scaleEl.scrollHeight;
      if (cardHeight <= 0 || availableWidth <= 0 || availableHeight <= 0) return;

      const compact = document.documentElement.classList.contains('layout-compact');
      const scaleCap = compact ? CENTER_SCALE_CAP : 1;
      const scale = Math.min(scaleCap, availableWidth / CARD_LAYOUT_WIDTH);
      const visualWidth = CARD_LAYOUT_WIDTH * scale;
      const visualHeight = cardHeight * scale;
      const fits = visualHeight <= availableHeight + 1;

      scaleEl.style.width = `${CARD_LAYOUT_WIDTH}px`;
      scaleEl.style.transform = `scale(${scale})`;
      scaleEl.style.transformOrigin = 'top left';
      sizer.style.width = `${visualWidth}px`;
      sizer.style.height = `${visualHeight}px`;
      sizer.style.overflow = fits ? 'visible' : 'hidden';
      sheet.style.width = `${visualWidth}px`;
      sheet.style.height = `${fits ? visualHeight : availableHeight}px`;
      sheet.style.maxHeight = 'none';
      sheet.style.overflow = fits ? 'visible' : 'auto';
    };

    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(scaleEl);
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    window.addEventListener('resize', fit);

    return () => {
      observer.disconnect();
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      window.removeEventListener('resize', fit);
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
      >
        {useCenter ? (
          <div ref={sizerRef} className="create-sheet-sizer">
            <div ref={scaleRef} className="create-sheet-scale">
              {sheetBody}
            </div>
          </div>
        ) : sheetBody}
      </div>
    </div>,
    document.body
  );
}
