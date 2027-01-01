import { isAppShell, isNative, nativePlatform } from './platform';

export const REMINDER_LEAD_MINUTES = 10;
// iOS keeps at most 64 pending local notifications per app.
export const MAX_REMINDERS = 60;
const ANDROID_CHANNEL = 'upcoming-reminders';

export function remindersSupported() {
  return isAppShell();
}

function startOf(item) {
  const date = /^(\d{4})-(\d{2})-(\d{2})/.exec(item?.deadline || '');
  const time = /^(\d{1,2}):(\d{2})/.exec(item?.startTime || '');
  if (!date || !time) return null;
  return new Date(Number(date[1]), Number(date[2]) - 1, Number(date[3]), Number(time[1]), Number(time[2]));
}

/** The soonest upcoming reminders for timed, unfinished items. */
export function planReminders(items, now = new Date()) {
  const planned = [];
  for (const item of items || []) {
    if (!item || item.status === 'completed') continue;
    const start = startOf(item);
    if (!start) continue;
    const at = new Date(start.getTime() - REMINDER_LEAD_MINUTES * 60000);
    if (at <= now) continue;
    planned.push({ item, at });
  }
  planned.sort((a, b) => a.at - b.at);
  return planned.slice(0, MAX_REMINDERS).map(({ item, at }, index) => ({
    id: index + 1,
    title: item.title || item.name || 'Upcoming item',
    body: `Starts in ${REMINDER_LEAD_MINUTES} minutes`,
    schedule: { at, allowWhileIdle: true },
    extra: { itemId: item.id },
    channelId: ANDROID_CHANNEL,
  }));
}

async function withPlugin(fn) {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  return fn(LocalNotifications);
}

async function ensureAndroidChannel(plugin) {
  if (nativePlatform() !== 'android') return;
  await plugin.createChannel({
    id: ANDROID_CHANNEL,
    name: 'Upcoming reminders',
    description: 'Alerts 10 minutes before scheduled tasks and events.',
    importance: 4,
    visibility: 1,
  });
}

/** Asks for notification permission. Resolves true when granted. */
export async function requestReminderPermission() {
  if (!isNative()) return true;
  try {
    return await withPlugin(async (plugin) => {
      await ensureAndroidChannel(plugin);
      let { display } = await plugin.checkPermissions();
      if (display !== 'granted' && display !== 'denied') ({ display } = await plugin.requestPermissions());
      return display === 'granted';
    });
  } catch {
    return false;
  }
}

let chain = Promise.resolve();
let lastPlan = null;

/** Replaces all scheduled reminders. Calls run one at a time. */
export function syncReminders(items, enabled) {
  if (!isNative()) return Promise.resolve();
  const notifications = enabled ? planReminders(items) : [];
  const signature = JSON.stringify(notifications);
  if (signature === lastPlan) return chain;
  lastPlan = signature;
  chain = chain.then(() => withPlugin(async (plugin) => {
    await ensureAndroidChannel(plugin);
    const { display } = await plugin.checkPermissions();
    if (display !== 'granted') return;
    const pending = await plugin.getPending();
    if (pending.notifications.length) {
      await plugin.cancel({ notifications: pending.notifications.map(({ id }) => ({ id })) });
    }
    if (notifications.length) await plugin.schedule({ notifications });
  })).catch((err) => {
    lastPlan = null;
    console.error('Could not schedule reminders', err);
  });
  return chain;
}

export function clearReminders() {
  lastPlan = null;
  return syncReminders([], false);
}
