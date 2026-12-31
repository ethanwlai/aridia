import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase', async () => {
  const { createFakeSupabase } = await import('./helpers/fakeSupabase');
  return { supabase: createFakeSupabase(), isSupabaseConfigured: true };
});

import { supabase } from '../src/lib/supabase';
import { newItemId, toRow } from '../src/lib/items';
import * as sync from '../src/lib/sync';

const USER = 'user-1';
const task = (title) => ({ id: newItemId(), title, type: 'task' });
const setOnline = (on) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(on);

beforeEach(() => {
  localStorage.clear();
  Object.assign(supabase.state, { rows: [], fail: null, calls: [], userId: USER });
});
afterEach(() => vi.restoreAllMocks());

describe('offline sync', () => {
  it('caches the calendar and serves it offline', async () => {
    supabase.state.rows = [toRow(task('A'), USER)];
    expect((await sync.syncCalendar(USER)).offline).toBe(false);
    setOnline(false);
    const result = await sync.syncCalendar(USER);
    expect(result.offline).toBe(true);
    expect(result.items[0].title).toBe('A');
  });

  it('fails offline without a cache', async () => {
    setOnline(false);
    await expect(sync.syncCalendar(USER)).rejects.toBeTruthy();
  });

  it('queues edits offline and sends them on reconnect', async () => {
    await sync.syncCalendar(USER);
    setOnline(false);
    const t = task('New');
    sync.enqueue(USER, 'insert', t);
    sync.enqueue(USER, 'update', { ...t, title: 'Edited' });
    expect(sync.pendingCount(USER)).toBe(1);
    expect((await sync.flushQueue(USER)).offline).toBe(true);
    expect((await sync.syncCalendar(USER)).items[0].title).toBe('Edited');
    setOnline(true);
    expect((await sync.flushQueue(USER)).offline).toBe(false);
    expect(supabase.state.rows[0].title).toBe('Edited');
    expect(sync.pendingCount(USER)).toBe(0);
  });

  it('keeps writes through network errors and missing sessions', async () => {
    sync.enqueue(USER, 'insert', task('A'));
    supabase.state.fail = { message: 'TypeError: Load failed' };
    expect((await sync.flushQueue(USER)).offline).toBe(true);
    supabase.state.fail = null;
    supabase.state.userId = null;
    expect((await sync.flushQueue(USER)).offline).toBe(true);
    expect(sync.pendingCount(USER)).toBe(1);
  });

  it('drops rejected writes and reports them', async () => {
    sync.enqueue(USER, 'insert', task('A'));
    supabase.state.fail = { message: 'bad', status: 400 };
    const result = await sync.flushQueue(USER);
    expect(result.rejected).toHaveLength(1);
    expect(sync.pendingCount(USER)).toBe(0);
  });

  it('keeps an edit made while the insert is in flight', async () => {
    const t = task('A');
    sync.enqueue(USER, 'insert', t);
    const run = sync.flushQueue(USER);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    sync.enqueue(USER, 'update', { ...t, title: 'B' });
    await run;
    await sync.flushQueue(USER);
    expect(supabase.state.rows.map((r) => r.title)).toEqual(['B']);
  });

  it('deletes and isolates users', async () => {
    const t = task('A');
    supabase.state.rows = [toRow(t, USER)];
    sync.enqueue(USER, 'delete', t);
    expect(sync.pendingCount('other')).toBe(0);
    await sync.flushQueue(USER);
    expect(supabase.state.rows).toHaveLength(0);
  });
});
