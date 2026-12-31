import { isNative } from './platform';

export function isOffline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

const NETWORK_MESSAGE = /failed to fetch|networkerror|network request failed|load failed|fetch failed|network connection|internet connection|timed out|timeout|aborted/i;

/** True for failures worth retrying later: no connection, timeouts, and server outages. */
export function isTransientError(error) {
  if (!error) return false;
  if (isOffline()) return true;
  if (error.name === 'AuthRetryableFetchError' || error.name === 'FunctionsFetchError' || error.name === 'AbortError') return true;
  const status = Number(error.status);
  if (error.status === 0 || /FetchError/.test(error.message || '')) return true;
  if (status === 408 || status === 429 || status >= 500) return true;
  if (error.code === 'PGRST301' || error.code === 'PGRST303') return true;
  return NETWORK_MESSAGE.test(error.message || '');
}

/** Calls `callback` when the device comes back online or the app returns to the foreground. */
export function onReconnect(callback) {
  const online = () => callback('online');
  const visible = () => {
    if (document.visibilityState === 'visible') callback('resume');
  };
  window.addEventListener('online', online);
  let handle = null;
  let stopped = false;
  if (isNative()) {
    import('@capacitor/app').then(({ App }) => App.addListener('resume', () => callback('resume'))).then((h) => {
      if (stopped) h.remove();
      else handle = h;
    });
  } else {
    document.addEventListener('visibilitychange', visible);
  }
  return () => {
    stopped = true;
    window.removeEventListener('online', online);
    document.removeEventListener('visibilitychange', visible);
    handle?.remove();
  };
}

export function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('Request timed out'), { name: 'AbortError' })), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
