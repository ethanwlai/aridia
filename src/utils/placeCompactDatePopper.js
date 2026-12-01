const GAP = 8;
const PORTAL_ID = 'aridia-datepicker-portal';

export function isCompactDateLayout() {
  return typeof document !== 'undefined'
    && document.documentElement.classList.contains('layout-compact');
}

function readSafeArea() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
  document.body.appendChild(probe);
  const style = getComputedStyle(probe);
  const inset = {
    top: parseFloat(style.paddingTop) || 0,
    right: parseFloat(style.paddingRight) || 0,
    bottom: parseFloat(style.paddingBottom) || 0,
    left: parseFloat(style.paddingLeft) || 0,
  };
  probe.remove();
  return inset;
}

function findPopper() {
  return document.getElementById(PORTAL_ID)?.querySelector('.react-datepicker-popper')
    || document.querySelector('.taskform-datepicker-popper, .aridia-datepicker-popper');
}

export function datePickerTrigger(datePickerRef) {
  const input = datePickerRef?.current?.input;
  if (!input) return null;
  return input.closest?.('.react-datepicker-wrapper') || input;
}

export function placeCompactDatePopper(trigger) {
  if (!isCompactDateLayout() || !trigger) return false;
  const popper = findPopper();
  if (!popper) return false;

  popper.style.setProperty('--dp-max-height', 'none');
  popper.classList.remove('is-capped');

  const calendar = popper.querySelector('.react-datepicker') || popper;
  const width = calendar.offsetWidth || popper.getBoundingClientRect().width;
  const height = calendar.offsetHeight || popper.getBoundingClientRect().height;
  if (!width || !height) return false;

  const viewport = window.visualViewport;
  const originTop = viewport ? viewport.offsetTop : 0;
  const originLeft = viewport ? viewport.offsetLeft : 0;
  const viewWidth = viewport ? viewport.width : window.innerWidth;
  const viewHeight = viewport ? viewport.height : window.innerHeight;
  const inset = readSafeArea();
  const minTop = GAP + inset.top;
  const minLeft = GAP + inset.left;
  const maxBottom = viewHeight - GAP - inset.bottom;
  const maxRight = viewWidth - GAP - inset.right;

  const triggerRect = trigger.getBoundingClientRect();
  const spaceBelow = maxBottom - (triggerRect.bottom + GAP);
  const spaceAbove = triggerRect.top - GAP - minTop;
  const fitsBelow = height <= spaceBelow;
  const fitsAbove = height <= spaceAbove;
  const placeBelow = fitsBelow || (!fitsAbove && spaceBelow >= spaceAbove);

  const room = Math.max(0, placeBelow ? spaceBelow : spaceAbove);
  const viewportRoom = Math.max(0, maxBottom - minTop);
  const usedHeight = Math.min(height, room > 0 ? room : viewportRoom, viewportRoom);
  let top = placeBelow
    ? triggerRect.bottom + GAP
    : triggerRect.top - GAP - usedHeight;
  top = Math.max(minTop, Math.min(top, maxBottom - usedHeight));

  let left = triggerRect.left;
  const field = trigger.closest('.taskform-meta-field, .taskform-day-field');
  const label = field?.querySelector('label');
  if (label) {
    const range = document.createRange();
    range.selectNodeContents(label);
    const labelRect = range.getBoundingClientRect();
    range.detach?.();
    const popBottom = top + usedHeight;
    const overlapsLabel = top < labelRect.bottom && popBottom > labelRect.top
      && left < labelRect.right && left + width > labelRect.left;
    if (overlapsLabel) left = labelRect.right + GAP;
  }
  if (left + width > maxRight) left = maxRight - width;
  if (left < minLeft) left = minLeft;

  popper.style.setProperty('--dp-top', `${top + originTop}px`);
  popper.style.setProperty('--dp-left', `${left + originLeft}px`);
  if (usedHeight < height - 1) {
    popper.style.setProperty('--dp-max-height', `${usedHeight}px`);
    popper.classList.add('is-capped');
  }
  return true;
}

export function watchCompactDatePopper(datePickerRef) {
  if (!isCompactDateLayout()) return () => {};

  let alive = true;
  let frame = 0;
  const run = () => {
    if (!alive) return;
    placeCompactDatePopper(datePickerTrigger(datePickerRef));
  };

  run();
  frame = requestAnimationFrame(() => {
    run();
    frame = requestAnimationFrame(run);
  });

  window.addEventListener('resize', run);
  window.addEventListener('scroll', run, true);
  const viewport = window.visualViewport;
  viewport?.addEventListener('resize', run);
  viewport?.addEventListener('scroll', run);

  return () => {
    alive = false;
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', run);
    window.removeEventListener('scroll', run, true);
    viewport?.removeEventListener('resize', run);
    viewport?.removeEventListener('scroll', run);
  };
}
