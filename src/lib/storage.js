// Synchronous key-value storage. On the web this is localStorage. In the native
// apps, values are held in memory and persisted to a file in the app container,
// because the WebView may evict its own storage.
import { isNative } from './platform';

const FILE = 'aridia-store.json';
const PREFIX = 'aridia-';

let memory = null;
let persist = null;
let flushTimer = null;
let writing = Promise.resolve();

function flush() {
  clearTimeout(flushTimer);
  flushTimer = null;
  if (!memory || !persist) return writing;
  const snapshot = JSON.stringify(Object.fromEntries(memory));
  writing = writing.then(() => persist(snapshot)).catch((err) => {
    console.error('Could not persist local data', err);
  });
  return writing;
}

function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(flush, 50);
}

export function flushStorage() {
  return flush();
}

/** Switches storage to an in-memory map backed by `backend`. Exported for tests. */
export async function attachBackend(backend) {
  const raw = await backend.read();
  const stored = raw ? JSON.parse(raw) : {};
  memory = new Map(Object.entries(stored));
  persist = backend.write;
  let migrated = false;
  try {
    const legacy = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(PREFIX)) legacy.push(key);
    }
    for (const key of legacy) {
      if (!memory.has(key)) memory.set(key, localStorage.getItem(key));
      migrated = true;
    }
    if (migrated) {
      await flush();
      legacy.forEach((key) => localStorage.removeItem(key));
    }
  } catch {
    // Nothing to migrate.
  }
}

export function detachBackend() {
  clearTimeout(flushTimer);
  flushTimer = null;
  memory = null;
  persist = null;
}

export async function initStorage() {
  if (!isNative() || memory) return;
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
  const directory = Directory.Library;
  const backup = `${FILE}.bak`;
  const readValid = async (path) => {
    const { data } = await Filesystem.readFile({ path, directory, encoding: Encoding.UTF8 });
    try {
      JSON.parse(data);
      return data;
    } catch {
      return null;
    }
  };
  const write = (path, data) => Filesystem.writeFile({ path, directory, data, encoding: Encoding.UTF8 });
  await attachBackend({
    async read() {
      const { files } = await Filesystem.readdir({ path: '', directory });
      const names = new Set(files.map((f) => f.name));
      const main = names.has(FILE) ? await readValid(FILE) : null;
      if (main) return main;
      return names.has(backup) ? readValid(backup) : null;
    },
    // Two sequential copies, so an interrupted write always leaves one intact.
    async write(data) {
      await write(backup, data);
      await write(FILE, data);
    },
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && flushTimer) flush();
  });
}

export const storage = {
  getItem(key) {
    if (memory) return memory.has(key) ? memory.get(key) : null;
    return localStorage.getItem(key);
  },
  setItem(key, value) {
    if (memory) {
      memory.set(key, String(value));
      scheduleFlush();
      return;
    }
    localStorage.setItem(key, value);
  },
  removeItem(key) {
    if (memory) {
      if (memory.delete(key)) scheduleFlush();
      return;
    }
    localStorage.removeItem(key);
  },
  keys() {
    if (memory) return [...memory.keys()];
    const out = [];
    for (let i = 0; i < localStorage.length; i += 1) out.push(localStorage.key(i));
    return out;
  },
};

export function readJson(key, fallback = null) {
  try {
    const raw = storage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function writeJson(key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeKeys(predicate) {
  try {
    storage.keys().filter((key) => key && predicate(key)).forEach((key) => storage.removeItem(key));
  } catch {
    // Storage unavailable.
  }
}

export const SEARCH_KEYS = ['aridia-recent-searches', 'aridia-popular-searches'];

export function clearSearchHistory() {
  removeKeys((key) => SEARCH_KEYS.includes(key));
}

/** Removes everything Aridia stored on this device. */
export function clearAllLocalData() {
  removeKeys((key) => key.startsWith(PREFIX));
  return flush();
}
