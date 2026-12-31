import { supabase } from './supabase';
import { storage } from './storage';

export const TASKS_STORAGE_KEY = 'aridia-tasks';
export const CONFLICT_CHOICE_KEY = 'aridia-conflict-choice';

/** Ids from the old in-memory demo. Never treat them as a person's calendar. */
const DEMO_ID_PREFIX = '11111111-1111-4111-8111-';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function newItemId() {
  return crypto.randomUUID();
}

function emptyToNull(value) {
  if (value === undefined || value === null || value === '') return null;
  return value;
}

function toIntOrNull(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function withoutDemoItems(items) {
  if (!Array.isArray(items)) return [];
  const real = items.filter((item) => !(typeof item?.id === 'string' && item.id.startsWith(DEMO_ID_PREFIX)));
  if (real.length !== items.length) {
    try {
      if (real.length === 0) storage.removeItem(TASKS_STORAGE_KEY);
      else storage.setItem(TASKS_STORAGE_KEY, JSON.stringify(real));
    } catch {
      // ignore quota / private mode
    }
  }
  return real;
}

export function loadLocalTasks() {
  return loadSavedLocalTasks();
}

/** Items actually written to this device. Demo seed rows are discarded. */
export function loadSavedLocalTasks() {
  try {
    const saved = storage.getItem(TASKS_STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return withoutDemoItems(parsed);
  } catch {
    return [];
  }
}

export function saveLocalTasks(tasks) {
  try {
    storage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
    return true;
  } catch {
    return false;
  }
}

export function clearConflictChoice() {
  try {
    storage.removeItem(CONFLICT_CHOICE_KEY);
  } catch {
    // ignore quota / private mode
  }
}

export function rememberConflictChoice(userId, choice) {
  try {
    storage.setItem(CONFLICT_CHOICE_KEY, JSON.stringify({ userId, choice }));
  } catch {
    // ignore quota / private mode
  }
}

export function readConflictChoice(userId) {
  try {
    const raw = storage.getItem(CONFLICT_CHOICE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.userId === userId ? parsed.choice : null;
  } catch {
    return null;
  }
}

export function clearLocalTasks() {
  storage.removeItem(TASKS_STORAGE_KEY);
}

export function toRow(item, userId, { newId = false } = {}) {
  return {
    id: !newId && isUuid(item.id) ? item.id : newItemId(),
    user_id: userId,
    title: item.title || item.name || 'Untitled',
    description: emptyToNull(item.description),
    type: item.type === 'event' ? 'event' : 'task',
    status: item.status === 'completed' ? 'completed' : 'active',
    deadline: emptyToNull(item.deadline),
    end_deadline: emptyToNull(item.endDeadline),
    start_time: emptyToNull(item.startTime),
    end_time: emptyToNull(item.endTime),
    time: emptyToNull(item.time),
    energy: toIntOrNull(item.energy),
    priority: toIntOrNull(item.priority),
    duration: toIntOrNull(item.duration),
    task_type: item.taskType ?? null,
  };
}

export function fromRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    name: row.title,
    description: row.description || '',
    type: row.type,
    status: row.status || 'active',
    deadline: row.deadline || '',
    endDeadline: row.end_deadline || null,
    startTime: row.start_time || '',
    endTime: row.end_time || '',
    time: row.time || '',
    energy: row.energy,
    priority: row.priority,
    duration: row.duration,
    taskType: row.task_type,
  };
}

function raise({ error, status }) {
  if (error) {
    if (status !== undefined && error.status === undefined) {
      try { error.status = status; } catch { /* frozen */ }
    }
    throw error;
  }
}

const PAGE_SIZE = 1000;

export async function fetchCloudItems(userId) {
  if (!supabase || !userId) return [];
  const rows = [];
  // Supabase caps each response at 1000 rows.
  for (let from = 0; ; from += PAGE_SIZE) {
    const result = await supabase
      .from('items')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    raise(result);
    const page = result.data || [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return rows.map(fromRow);
}

/** Idempotent write used by the sync queue. */
export async function upsertCloudItem(item, userId) {
  if (!supabase) return;
  raise(await supabase.from('items').upsert(toRow(item, userId), { onConflict: 'id' }));
}

/** Updates an existing row. Resolves false when the row no longer exists. */
export async function patchCloudItem(item, userId) {
  if (!supabase) return true;
  const row = toRow(item, userId);
  const result = await supabase.from('items').update(row).eq('id', row.id).eq('user_id', userId).select('id');
  raise(result);
  return (result.data || []).length > 0;
}

export async function insertCloudItem(item, userId) {
  if (!supabase) return item;
  const row = toRow(item, userId);
  const { data, error } = await supabase.from('items').insert(row).select().single();
  if (error) throw error;
  return fromRow(data);
}

// Signed-in edits from two tabs use last write wins. There is no version check.
export async function updateCloudItem(item, userId) {
  if (!supabase) return item;
  if (!isUuid(item.id)) {
    return insertCloudItem(item, userId);
  }
  const row = toRow(item, userId);
  const { data, error } = await supabase
    .from('items')
    .update(row)
    .eq('id', row.id)
    .eq('user_id', userId)
    .select()
    .single();
  if (error) throw error;
  return fromRow(data);
}

export async function deleteCloudItem(itemId, userId) {
  if (!supabase || !userId) return;
  if (!isUuid(itemId)) return;
  raise(await supabase
    .from('items')
    .delete()
    .eq('id', itemId)
    .eq('user_id', userId));
}

async function deleteCloudIds(userId, ids) {
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const { error } = await supabase.from('items').delete().eq('user_id', userId).in('id', chunk);
    if (error) throw error;
  }
}

export async function uploadLocalItems(items, userId) {
  // Keep existing UUIDs so a retry upserts the same rows instead of inserting copies.
  const rows = items.map((item) => toRow(item, userId, { newId: !isUuid(item.id) }));
  if (!supabase || !rows.length) return rows.map((row) => fromRow(row));
  const { data, error } = await supabase.from('items').upsert(rows, { onConflict: 'id' }).select();
  if (error) throw error;
  return (data || []).map(fromRow);
}

export async function replaceCloudWithLocal(items, userId) {
  if (!supabase) return items;
  const uploaded = items.length ? await uploadLocalItems(items, userId) : [];
  const keep = new Set(uploaded.map((item) => item.id));
  const existing = await fetchCloudItems(userId);
  const staleIds = existing.map((item) => item.id).filter((id) => id && !keep.has(id));
  if (staleIds.length) await deleteCloudIds(userId, staleIds);
  return uploaded;
}
