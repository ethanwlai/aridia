import { apiUrl, isNative, nativePlatform, SCREENSHOT_MODE } from './platform';
import { withTimeout } from './network';
import { readJson, removeKeys, writeJson } from './storage';
import { updateSettings } from './settings';
import { formatDateKey } from '../utils/calendarItems';

const CACHE_KEY = 'aridia-forecast';
const FRESH_MS = 30 * 60 * 1000;
const HISTORY_DAYS = 30;

/** About 1 km of precision is plenty for a forecast. */
export function roundCoord(value) {
  return Math.round(Number(value) * 100) / 100;
}

export function formatTemp(fahrenheit, units) {
  const value = units === 'C' ? ((fahrenheit - 32) * 5) / 9 : fahrenheit;
  return `${Math.round(value) || 0}°`;
}

export function cityLabel(city) {
  return [city.name, city.state, city.country].filter(Boolean).join(', ');
}

export async function getDeviceCoords() {
  let coords;
  if (isNative()) {
    const { Geolocation } = await import('@capacitor/geolocation');
    if (nativePlatform() === 'android') {
      const current = await Geolocation.checkPermissions();
      if (current.coarseLocation !== 'granted' && current.location !== 'granted') {
        const next = await Geolocation.requestPermissions({ permissions: ['coarseLocation'] });
        if (next.coarseLocation !== 'granted' && next.location !== 'granted') {
          throw new Error('Location unavailable');
        }
      }
    }
    ({ coords } = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 10000, maximumAge: FRESH_MS }));
  } else {
    if (!navigator.geolocation) throw new Error('Location unavailable');
    ({ coords } = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: false, timeout: 10000, maximumAge: FRESH_MS });
    }));
  }
  return { lat: roundCoord(coords.latitude), lon: roundCoord(coords.longitude) };
}

export function clearWeatherCache() {
  removeKeys((key) => [CACHE_KEY, 'aridia-weather-cache', 'aridia-weather-timestamp', 'aridia-weekly-weather-snapshots', 'aridia-daily-weather'].includes(key));
}

export function setWeatherSource(source) {
  clearWeatherCache();
  updateSettings({ weather: source });
}

async function getJson(path) {
  const res = await withTimeout(fetch(apiUrl(path)), 12000);
  if (!res.ok) throw new Error(`Weather request failed (${res.status})`);
  return res.json();
}

export async function searchCities(query) {
  const data = await getJson(`/api/geocode?${new URLSearchParams({ q: query.trim() })}`);
  return (data.results || []).filter((city) => city.name && Number.isFinite(city.lat) && Number.isFinite(city.lon));
}

export function forecastByDate(data, now = new Date()) {
  const days = {};
  (data?.daily || []).forEach((day, index) => {
    if (!Number.isFinite(day?.high) || !Number.isFinite(day?.low)) return;
    let key = day.date;
    if (!key) {
      // The server starts the list at today in the forecast location.
      key = formatDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + index));
    }
    days[key] = { high: day.high, low: day.low, icon: day.icon, description: day.description };
  });
  return days;
}

function sampleForecast() {
  const icons = [['01d', 'Clear'], ['02d', 'Clouds'], ['10d', 'Rain'], ['03d', 'Clouds']];
  return forecastByDate({
    daily: Array.from({ length: 10 }, (_, i) => ({ high: 64 + ((i * 3) % 9), low: 49 + (i % 5), icon: icons[i % 4][0], description: icons[i % 4][1] })),
  });
}

const inflight = new Map();

/** Returns { [yyyy-mm-dd]: { high, low, icon, description } } in Fahrenheit. */
export async function loadForecast(source) {
  if (SCREENSHOT_MODE) return sampleForecast();
  const sourceKey = source.mode === 'city' ? `city:${source.lat},${source.lon}` : 'device';
  const cached = readJson(CACHE_KEY);
  const same = cached?.sourceKey === sourceKey ? cached : null;
  if (same && Date.now() - same.at < FRESH_MS) return same.days;
  if (inflight.has(sourceKey)) return inflight.get(sourceKey);

  const run = (async () => {
    try {
      const coords = source.mode === 'city' ? source : await getDeviceCoords();
      const params = new URLSearchParams({ lat: String(roundCoord(coords.lat)), lon: String(roundCoord(coords.lon)) });
      const fresh = forecastByDate(await getJson(`/api/weather?${params}`));
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - HISTORY_DAYS);
      const cutoffKey = formatDateKey(cutoff);
      const days = { ...fresh };
      for (const [key, value] of Object.entries(same?.days || {})) {
        if (!days[key] && key >= cutoffKey) days[key] = value;
      }
      writeJson(CACHE_KEY, { sourceKey, at: Date.now(), days });
      return days;
    } catch (err) {
      if (same) return same.days;
      throw err;
    }
  })().finally(() => inflight.delete(sourceKey));
  inflight.set(sourceKey, run);
  return run;
}
