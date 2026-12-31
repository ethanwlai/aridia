import { isAppShell } from './platform';
import { storage } from './storage';

export const GUEST_FLAG_KEY = 'aridia-guest';

// The app remembers guest mode across launches. The website keeps it per tab.
function store() {
  return isAppShell() ? storage : sessionStorage;
}

export function isGuestSession() {
  try {
    return store().getItem(GUEST_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

export function setGuestSession() {
  try {
    store().setItem(GUEST_FLAG_KEY, '1');
  } catch {
    // ignore quota / private mode
  }
}

export function clearGuestSession() {
  try {
    sessionStorage.removeItem(GUEST_FLAG_KEY);
    storage.removeItem(GUEST_FLAG_KEY);
  } catch {
    // ignore
  }
}

export const SHOW_LANDING_EVENT = 'aridia-show-landing';

export function requestShowLanding() {
  if (!isAppShell()) clearGuestSession();
  window.dispatchEvent(new Event(SHOW_LANDING_EVENT));
}
