import { useSyncExternalStore } from 'react';
import { readJson, writeJson } from './storage';

const KEY = 'aridia-settings';

export const DEFAULT_SETTINGS = {
  // weather: null (off), { mode: 'device' }, or { mode: 'city', name, lat, lon }
  weather: null,
  units: 'F',
  reminders: false,
  crashReports: false,
};

const listeners = new Set();
let snapshot = null;

export function getSettings() {
  if (!snapshot) snapshot = { ...DEFAULT_SETTINGS, ...readJson(KEY, {}) };
  return snapshot;
}

export function updateSettings(patch) {
  snapshot = { ...getSettings(), ...patch };
  writeJson(KEY, snapshot);
  listeners.forEach((listener) => listener());
}

export function resetSettings() {
  snapshot = null;
  getSettings();
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSettings() {
  return useSyncExternalStore(subscribe, getSettings);
}
