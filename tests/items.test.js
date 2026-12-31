import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase', async () => {
  const { createFakeSupabase } = await import('./helpers/fakeSupabase');
  return { supabase: createFakeSupabase(), isSupabaseConfigured: true };
});

import { supabase } from '../src/lib/supabase';
import * as items from '../src/lib/items';
import { clearGuestSession, isGuestSession, setGuestSession } from '../src/lib/guest';

const USER = 'user-1';
const task = (title, extra = {}) => ({ id: items.newItemId(), title, type: 'task', ...extra });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  supabase.state.rows = [];
  supabase.state.fail = null;
  supabase.state.calls = [];
});

describe('guest storage', () => {
  it('tracks the guest session', () => {
    expect(isGuestSession()).toBe(false);
    setGuestSession();
    expect(isGuestSession()).toBe(true);
    clearGuestSession();
    expect(isGuestSession()).toBe(false);
  });

  it('saves, loads, and clears local tasks', () => {
    const t = task('Read');
    expect(items.saveLocalTasks([t])).toBe(true);
    expect(items.loadSavedLocalTasks()).toEqual([t]);
    items.clearLocalTasks();
    expect(items.loadSavedLocalTasks()).toEqual([]);
  });

  it('drops demo rows and tolerates corrupt data', () => {
    items.saveLocalTasks([{ id: '11111111-1111-4111-8111-000000000001' }]);
    expect(items.loadSavedLocalTasks()).toEqual([]);
    localStorage.setItem(items.TASKS_STORAGE_KEY, '{oops');
    expect(items.loadSavedLocalTasks()).toEqual([]);
  });

  it('remembers the conflict choice per user', () => {
    items.rememberConflictChoice(USER, 'cloud');
    expect(items.readConflictChoice(USER)).toBe('cloud');
    expect(items.readConflictChoice('other')).toBe(null);
    items.clearConflictChoice();
    expect(items.readConflictChoice(USER)).toBe(null);
  });
});

describe('cloud sync', () => {
  it('round-trips an item through the row mapping', () => {
    const t = task('Plan', { startTime: '09:00', endTime: '10:00', deadline: '2026-12-30', energy: '3' });
    const back = items.fromRow(items.toRow(t, USER));
    expect(back).toMatchObject({ id: t.id, title: 'Plan', startTime: '09:00', deadline: '2026-12-30', energy: 3, status: 'active' });
  });

  it('inserts, updates, and deletes', async () => {
    const t = task('One');
    await items.insertCloudItem(t, USER);
    await items.updateCloudItem({ ...t, title: 'Two' }, USER);
    expect((await items.fetchCloudItems(USER)).map((i) => i.title)).toEqual(['Two']);
    await items.deleteCloudItem(t.id, USER);
    expect(await items.fetchCloudItems(USER)).toEqual([]);
  });

  it('surfaces server errors', async () => {
    supabase.state.fail = { message: 'nope' };
    await expect(items.fetchCloudItems(USER)).rejects.toMatchObject({ message: 'nope' });
  });
});

describe('guest migration', () => {
  it('uploads idempotently', async () => {
    const local = [task('A'), task('B')];
    await items.uploadLocalItems(local, USER);
    await items.uploadLocalItems(local, USER);
    expect(supabase.state.rows).toHaveLength(2);
  });

  it('replaces the cloud calendar with the local one', async () => {
    await items.insertCloudItem(task('Old'), USER);
    await items.replaceCloudWithLocal([task('New')], USER);
    expect((await items.fetchCloudItems(USER)).map((i) => i.title)).toEqual(['New']);
  });
});
