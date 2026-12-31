// Offline support for signed-in calendars: a per-user cache plus a persistent
// queue of pending writes. Every write goes through the queue so order is kept.
import { deleteCloudItem, fetchCloudItems, patchCloudItem, upsertCloudItem } from './items';
import { isOffline, isTransientError, withTimeout } from './network';
import { supabase } from './supabase';
import { readJson, removeKeys, storage, writeJson } from './storage';

const CACHE_PREFIX = 'aridia-cache:';
const QUEUE_PREFIX = 'aridia-queue:';
const REQUEST_TIMEOUT_MS = 15000;

const inFlight = new Map();
let seq = 0;

export function readCache(userId) {
  const cached = readJson(CACHE_PREFIX + userId);
  return Array.isArray(cached) ? cached : null;
}

export function writeCache(userId, items) {
  writeJson(CACHE_PREFIX + userId, items);
}

export function readQueue(userId) {
  const queue = readJson(QUEUE_PREFIX + userId);
  return Array.isArray(queue) ? queue : [];
}

function writeQueue(userId, queue) {
  if (queue.length) writeJson(QUEUE_PREFIX + userId, queue);
  else storage.removeItem(QUEUE_PREFIX + userId);
}

export function pendingCount(userId) {
  return userId ? readQueue(userId).length : 0;
}

/** Drops cached calendars. Pending writes are kept unless `includeQueue` is set. */
export function clearUserCache(userId, { includeQueue = false } = {}) {
  removeKeys((key) => key === CACHE_PREFIX + userId || (includeQueue && key === QUEUE_PREFIX + userId));
}

/** type: 'insert' | 'update' | 'delete' */
export function enqueue(userId, type, item) {
  const queue = readQueue(userId);
  const index = queue.findIndex((op) => op.id === item.id);
  const previous = index >= 0 ? queue[index] : null;
  seq += 1;
  const rev = `${Date.now()}-${seq}-${Math.random().toString(36).slice(2, 7)}`;

  let next;
  if (type === 'delete') {
    // Always send the delete: an earlier insert may have reached the server.
    next = { id: item.id, type: 'delete', rev };
  } else {
    const kind = previous?.type === 'insert' || previous?.type === 'delete' ? 'insert' : type;
    next = { id: item.id, type: kind, item, rev };
  }
  if (index >= 0) queue[index] = next;
  else queue.push(next);
  writeQueue(userId, queue);
}

export function applyQueue(items, queue) {
  if (!queue.length) return items;
  const byId = new Map(items.map((item) => [item.id, item]));
  for (const op of queue) {
    if (op.type === 'delete') byId.delete(op.id);
    else if (op.type === 'insert' || byId.has(op.id)) byId.set(op.id, op.item);
  }
  return [...byId.values()];
}

// Without a live session, requests would run anonymously and look like an empty calendar.
async function ensureSession(userId) {
  const { data, error } = await withTimeout(supabase.auth.getSession(), REQUEST_TIMEOUT_MS);
  if (error || data?.session?.user?.id !== userId) {
    throw Object.assign(new Error('Session unavailable'), { status: 0 });
  }
}

async function send(userId, op) {
  if (op.type === 'delete') return deleteCloudItem(op.id, userId);
  if (op.type === 'insert') return upsertCloudItem(op.item, userId);
  // A missing row was deleted on another device, so the edit is dropped.
  return patchCloudItem(op.item, userId);
}

function settle(userId, op) {
  const queue = readQueue(userId);
  const index = queue.findIndex((entry) => entry.id === op.id);
  if (index < 0) return;
  if (queue[index].rev === op.rev) {
    queue.splice(index, 1);
  } else if (op.type === 'insert' && queue[index].type === 'insert') {
    queue[index] = { ...queue[index], type: 'update' };
  }
  writeQueue(userId, queue);
}

/**
 * Sends pending writes in order.
 * Resolves { offline, rejected } where rejected lists writes the server refused.
 */
export function flushQueue(userId) {
  if (inFlight.has(userId)) return inFlight.get(userId);
  const run = (async () => {
    const rejected = [];
    let checked = false;
    for (;;) {
      const [op] = readQueue(userId);
      if (!op) return { offline: false, rejected };
      if (isOffline()) return { offline: true, rejected };
      if (!checked) {
        try {
          await ensureSession(userId);
          checked = true;
        } catch {
          return { offline: true, rejected };
        }
      }
      try {
        await withTimeout(send(userId, op), REQUEST_TIMEOUT_MS);
      } catch (error) {
        if (isTransientError(error) || error?.status === 401) return { offline: true, rejected };
        rejected.push({ op, error });
      }
      settle(userId, op);
    }
  })().finally(() => inFlight.delete(userId));
  inFlight.set(userId, run);
  return run;
}

/** Pushes pending writes, then pulls the calendar. Falls back to the cache when offline. */
export async function syncCalendar(userId) {
  try {
    if (isOffline()) throw Object.assign(new Error('offline'), { status: 0 });
    const { offline, rejected } = await flushQueue(userId);
    if (offline) throw Object.assign(new Error('offline'), { status: 0 });
    await ensureSession(userId);
    const cloud = await withTimeout(fetchCloudItems(userId), REQUEST_TIMEOUT_MS);
    const items = applyQueue(cloud, readQueue(userId));
    writeCache(userId, items);
    return { items, offline: false, rejected };
  } catch (error) {
    const cached = readCache(userId);
    if (cached && isTransientError(error)) {
      return { items: applyQueue(cached, readQueue(userId)), offline: true, rejected: [] };
    }
    throw error;
  }
}
