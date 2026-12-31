/**
 * Profile the week calendar grid with a large sample calendar.
 *
 * Usage:
 *   node scripts/profile-calendar.mjs [baseUrl]
 *   PROFILE_URL=http://localhost:4173 node scripts/profile-calendar.mjs
 */
import { chromium } from 'playwright-core';
import { randomUUID } from 'node:crypto';

const BASE_URL = process.argv[2] || process.env.PROFILE_URL || 'http://localhost:4173';
const VIEWPORT = { width: 1440, height: 900 };
const TASK_TYPES = ['Work', 'School', 'Extra', 'Entertainment'];
const TOTAL_ITEMS = 1800;
const WEEK_ITEMS = 420;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function dateKey(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function hm(totalMinutes) {
  const clamped = Math.max(0, Math.min(23 * 60 + 45, totalMinutes));
  return `${pad2(Math.floor(clamped / 60))}:${pad2(clamped % 60)}`;
}

function makeItem(index, deadline, startMinutes, duration) {
  const startTime = hm(startMinutes);
  const endTime = hm(startMinutes + duration);
  const type = index % 3 === 0 ? 'event' : 'task';
  const title = `${type === 'event' ? 'Event' : 'Task'} ${index + 1}`;
  return {
    id: randomUUID(),
    title,
    name: title,
    description: `Sample item ${index + 1} for calendar profiling.`,
    type,
    status: 'active',
    deadline,
    endDeadline: null,
    startTime,
    endTime,
    time: `${startTime} - ${endTime}`,
    energy: (index % 5) + 1,
    priority: ((index * 3) % 5) + 1,
    duration,
    taskType: TASK_TYPES[index % TASK_TYPES.length],
  };
}

function buildSampleItems() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const items = [];

  for (let i = 0; i < WEEK_ITEMS; i += 1) {
    const dayOffset = (i % 7) - 3;
    const startMinutes = 7 * 60 + (i % 20) * 30;
    const duration = 30 + (i % 4) * 15;
    items.push(makeItem(i, dateKey(addDays(today, dayOffset)), startMinutes, duration));
  }

  const remaining = TOTAL_ITEMS - WEEK_ITEMS;
  for (let i = 0; i < remaining; i += 1) {
    const dayOffset = ((i * 17) % 365) - 182;
    const startMinutes = 8 * 60 + (i % 16) * 30;
    const duration = 30 + (i % 3) * 30;
    items.push(makeItem(WEEK_ITEMS + i, dateKey(addDays(today, dayOffset)), startMinutes, duration));
  }

  return items;
}

async function launchBrowser() {
  const errors = [];
  for (const channel of ['msedge', 'chrome']) {
    try {
      const browser = await chromium.launch({ channel, headless: true });
      return { browser, channel };
    } catch (err) {
      errors.push(`${channel}: ${err.message}`);
    }
  }
  throw new Error(`Could not launch msedge or chrome.\n${errors.join('\n')}`);
}

function summarizeProfile(profile, limit = 12) {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
  const selfTime = new Map();
  const hitCount = profile.samples?.length || 0;
  const intervalUs = hitCount > 1 && profile.endTime && profile.startTime
    ? (profile.endTime - profile.startTime) / hitCount
    : 1000;

  for (const sample of profile.samples || []) {
    selfTime.set(sample, (selfTime.get(sample) || 0) + 1);
  }

  return [...selfTime.entries()]
    .map(([id, hits]) => {
      const node = nodes.get(id);
      const frame = node?.callFrame || {};
      const name = frame.functionName || '(anonymous)';
      const url = (frame.url || '').split('/').pop() || '';
      return {
        name,
        url,
        ms: Number(((hits * intervalUs) / 1000).toFixed(2)),
        hits,
      };
    })
    .sort((a, b) => b.ms - a.ms)
    .slice(0, limit);
}

async function withProfiler(cdp, fn) {
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
  await cdp.send('Profiler.start');
  const started = performance.now();
  const result = await fn();
  const elapsed = performance.now() - started;
  const { profile } = await cdp.send('Profiler.stop');
  await cdp.send('Profiler.disable');
  return { elapsed, result, top: summarizeProfile(profile) };
}

async function readMetrics(cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  const wanted = [
    'Timestamp',
    'Documents',
    'Frames',
    'JSEventListeners',
    'Nodes',
    'LayoutCount',
    'RecalcStyleCount',
    'LayoutDuration',
    'RecalcStyleDuration',
    'ScriptDuration',
    'TaskDuration',
    'JSHeapUsedSize',
  ];
  const out = {};
  for (const metric of metrics) {
    if (wanted.includes(metric.name)) out[metric.name] = metric.value;
  }
  return out;
}

function deltaMetrics(before, after) {
  const keys = [
    'LayoutCount',
    'RecalcStyleCount',
    'LayoutDuration',
    'RecalcStyleDuration',
    'ScriptDuration',
    'TaskDuration',
    'Nodes',
    'JSEventListeners',
  ];
  const out = {};
  for (const key of keys) {
    if (before[key] == null || after[key] == null) continue;
    const diff = after[key] - before[key];
    out[key] = key.endsWith('Duration') ? Number((diff * 1000).toFixed(2)) : diff;
  }
  return out;
}

async function waitForCalendar(page) {
  await page.waitForSelector('.calendar-week-grid', { timeout: 30000 });
  await page.waitForSelector('.calendar-time-block', { timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll('.calendar-time-block').length > 0, {
    timeout: 30000,
  });
}

async function waitForPaint(page) {
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }));
}

async function headerSignature(page) {
  return page.evaluate(() => [...document.querySelectorAll('.day-header .day-number')]
    .map((el) => el.textContent)
    .join(','));
}

async function measureNavigation(page, cdp, direction) {
  const selector = direction === 'next'
    ? 'button.calendar-nav-arrow.right'
    : 'button.calendar-nav-arrow.left';
  const beforeHeader = await headerSignature(page);
  const beforeMetrics = await readMetrics(cdp);
  const profiled = await withProfiler(cdp, async () => {
    const t0 = await page.evaluate(() => performance.now());
    await page.click(selector);
    await page.waitForFunction((prev) => {
      const next = [...document.querySelectorAll('.day-header .day-number')]
        .map((el) => el.textContent)
        .join(',');
      return next && next !== prev;
    }, beforeHeader, { timeout: 15000 });
    await waitForPaint(page);
    const t1 = await page.evaluate(() => performance.now());
    return t1 - t0;
  });
  const afterMetrics = await readMetrics(cdp);
  return {
    wallMs: Number(profiled.elapsed.toFixed(2)),
    pageMs: Number(profiled.result.toFixed(2)),
    metrics: deltaMetrics(beforeMetrics, afterMetrics),
    top: profiled.top,
  };
}

async function measureSelect(page, cdp) {
  const beforeMetrics = await readMetrics(cdp);
  const profiled = await withProfiler(cdp, async () => {
    const t0 = await page.evaluate(() => performance.now());
    const block = page.locator('.calendar-time-block').first();
    await block.click({ force: true });
    await page.waitForSelector('.calendar-time-block.is-selected', { timeout: 10000 });
    await waitForPaint(page);
    const t1 = await page.evaluate(() => performance.now());
    return t1 - t0;
  });
  const afterMetrics = await readMetrics(cdp);
  const selected = await page.locator('.calendar-time-block.is-selected').count();
  return {
    wallMs: Number(profiled.elapsed.toFixed(2)),
    pageMs: Number(profiled.result.toFixed(2)),
    selected,
    metrics: deltaMetrics(beforeMetrics, afterMetrics),
    top: profiled.top,
  };
}

function printSection(title, data) {
  console.log(`\n=== ${title} ===`);
  console.log(JSON.stringify(data, null, 2));
}

async function main() {
  const items = buildSampleItems();
  const { browser, channel } = await launchBrowser();
  console.log(`Browser: ${channel}`);
  console.log(`URL: ${BASE_URL}`);
  console.log(`Sample items: ${items.length}`);

  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addInitScript(({ tasks }) => {
    localStorage.setItem('aridia-tasks', JSON.stringify(tasks));
    sessionStorage.setItem('aridia-guest', '1');
  }, { tasks: items });

  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');

  const navStart = performance.now();
  const initial = await withProfiler(cdp, async () => {
    await page.goto(`${BASE_URL.replace(/\/$/, '')}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitForCalendar(page);
    await waitForPaint(page);
    return page.evaluate(() => ({
      blocks: document.querySelectorAll('.calendar-time-block').length,
      cells: document.querySelectorAll('.calendar-cell').length,
      stored: JSON.parse(localStorage.getItem('aridia-tasks') || '[]').length,
    }));
  });
  const initialMetrics = await readMetrics(cdp);

  printSection('Initial render', {
    wallMs: Number((performance.now() - navStart).toFixed(2)),
    profiledMs: Number(initial.elapsed.toFixed(2)),
    ...initial.result,
    metrics: initialMetrics,
    top: initial.top,
  });

  const next1 = await measureNavigation(page, cdp, 'next');
  printSection('Week navigation next', next1);

  const prev1 = await measureNavigation(page, cdp, 'prev');
  printSection('Week navigation prev', prev1);

  const next2 = await measureNavigation(page, cdp, 'next');
  printSection('Week navigation next (repeat)', next2);

  const select = await measureSelect(page, cdp);
  printSection('Select block', select);

  const summary = {
    initialMs: Number(initial.elapsed.toFixed(2)),
    nextMs: next1.pageMs,
    prevMs: prev1.pageMs,
    nextRepeatMs: next2.pageMs,
    selectMs: select.pageMs,
    blocks: initial.result.blocks,
    nodes: initialMetrics.Nodes,
  };
  printSection('Summary', summary);

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
