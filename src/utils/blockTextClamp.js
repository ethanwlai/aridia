const lineHeightCache = new WeakMap();
let pendingLineCounts = [];
let lineCountFlushScheduled = false;

/** Pixel line-height for a rendered element. */
export function readLineHeight(el) {
  if (!el) return 16;
  const cached = lineHeightCache.get(el);
  if (cached) return cached;
  const cs = getComputedStyle(el);
  const lineHeight = parseFloat(cs.lineHeight);
  const value = (Number.isFinite(lineHeight) && lineHeight > 0)
    ? lineHeight
    : (Number.isFinite(parseFloat(cs.fontSize)) ? parseFloat(cs.fontSize) : 13) * 1.2;
  lineHeightCache.set(el, value);
  return value;
}

export function clearLineHeightCache(el) {
  if (el) lineHeightCache.delete(el);
}

/** Bottom of a block's content box, inside its padding. */
export function blockContentBottom(block, blockRect, computedStyle) {
  const rect = blockRect || block.getBoundingClientRect();
  const cs = computedStyle || getComputedStyle(block);
  const pad = parseFloat(cs.paddingBottom) || 0;
  return rect.bottom - pad;
}

/** Read a block's padding box once for label layout. */
export function readBlockBox(block) {
  if (!block) {
    return { rect: null, padTop: 0, padBottom: 0, clientHeight: 0 };
  }
  const cs = getComputedStyle(block);
  return {
    rect: block.getBoundingClientRect(),
    padTop: parseFloat(cs.paddingTop) || 0,
    padBottom: parseFloat(cs.paddingBottom) || 0,
    clientHeight: block.clientHeight,
    computedStyle: cs,
  };
}

function snapshotClampStyles(el) {
  return {
    display: el.style.display,
    webkitLineClamp: el.style.webkitLineClamp,
    webkitBoxOrient: el.style.webkitBoxOrient,
    overflow: el.style.overflow,
    maxHeight: el.style.maxHeight,
    whiteSpace: el.style.whiteSpace,
  };
}

function unclampForMeasure(el) {
  el.style.display = 'block';
  el.style.webkitLineClamp = 'unset';
  el.style.webkitBoxOrient = 'unset';
  el.style.overflow = 'visible';
  el.style.maxHeight = 'none';
  el.style.whiteSpace = 'normal';
}

function restoreClampStyles(el, snapshot) {
  el.style.display = snapshot.display;
  el.style.webkitLineClamp = snapshot.webkitLineClamp;
  el.style.webkitBoxOrient = snapshot.webkitBoxOrient;
  el.style.overflow = snapshot.overflow;
  el.style.maxHeight = snapshot.maxHeight;
  el.style.whiteSpace = snapshot.whiteSpace;
}

function measureUnclampedLines(el, lineHeight) {
  return Math.max(1, Math.round(el.scrollHeight / lineHeight));
}

/**
 * Measure wrapped lines for many nodes with one style write pass and one read pass.
 */
export function flushWrappedLineMeasurements() {
  lineCountFlushScheduled = false;
  const jobs = pendingLineCounts;
  pendingLineCounts = [];
  if (!jobs.length) return;

  const snapshots = jobs.map((job) => snapshotClampStyles(job.el));
  for (const job of jobs) unclampForMeasure(job.el);
  const lines = jobs.map((job) => measureUnclampedLines(job.el, job.lineHeight));
  jobs.forEach((job, index) => restoreClampStyles(job.el, snapshots[index]));
  jobs.forEach((job, index) => job.callback(lines[index]));
}

function scheduleLineCountFlush() {
  if (lineCountFlushScheduled) return;
  lineCountFlushScheduled = true;
  queueMicrotask(flushWrappedLineMeasurements);
}

/** Queue a wrapped-line count so sibling labels can share one layout pass. */
export function requestWrappedLines(el, lineHeight, callback) {
  if (!el || !(lineHeight > 0)) {
    callback(1);
    return;
  }
  pendingLineCounts.push({ el, lineHeight, callback });
  scheduleLineCountFlush();
}

/**
 * How many wrapped lines `el` would use if it were not line-clamped.
 * Restores inline styles before returning.
 */
export function countWrappedLines(el, lineHeight) {
  if (!el || !(lineHeight > 0)) return 1;
  if (pendingLineCounts.length) flushWrappedLineMeasurements();
  const snapshot = snapshotClampStyles(el);
  unclampForMeasure(el);
  const lines = measureUnclampedLines(el, lineHeight);
  restoreClampStyles(el, snapshot);
  return lines;
}

/** Clamp wrapped text. Ellipsis appears only past `lines`. */
export function lineClampStyle(lines) {
  const count = Math.max(1, lines || 1);
  return {
    display: '-webkit-box',
    WebkitBoxOrient: 'vertical',
    WebkitLineClamp: String(count),
    overflow: 'hidden',
    whiteSpace: 'normal',
    overflowWrap: 'break-word',
    minWidth: 0,
    minHeight: 0,
  };
}

/** Whole lines of `lineHeight` that fit in `budget` pixels. At least one. */
export function linesThatFit(budget, lineHeight) {
  if (!(lineHeight > 0)) return 1;
  return Math.max(1, Math.floor(budget / lineHeight));
}
