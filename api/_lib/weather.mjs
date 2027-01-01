import appConfig from '../../app.config.json' with { type: 'json' };

const DAY_SEC = 86400;
const RATE_MAX_CLIENTS = 5000;
const WEATHER_TTL_MS = 30 * 60 * 1000;
const GEOCODE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX = 300;
const RATE_LIMIT = 60;
const RATE_WINDOW_MS = 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 8000;
const SUCCESS_CACHE_CONTROL = 'public, s-maxage=1800, stale-while-revalidate=600';

const weatherCache = new Map();
const geocodeCache = new Map();
const inflight = new Map();
const rateBuckets = new Map();


function allowedOrigins() {
  const origins = new Set(['capacitor://localhost', 'https://localhost', 'http://localhost']);
  try {
    origins.add(new URL(appConfig.siteUrl).origin);
  } catch {
    // Ignore a malformed site URL and keep the built-in origins.
  }
  const extra = process.env.ALLOWED_ORIGINS;
  if (extra) {
    for (const part of extra.split(',')) {
      const origin = part.trim();
      if (origin) origins.add(origin);
    }
  }
  return origins;
}

function headerValue(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') {
    return headers.get(name) || headers.get(name.toLowerCase()) || '';
  }
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return Array.isArray(value) ? value[0] : value || '';
    }
  }
  return '';
}

function corsHeaders(headers) {
  const origin = String(headerValue(headers, 'origin') || '');
  const out = { Vary: 'Origin' };
  if (origin && allowedOrigins().has(origin)) {
    out['Access-Control-Allow-Origin'] = origin;
    out['Access-Control-Allow-Methods'] = 'GET, OPTIONS';
    out['Access-Control-Allow-Headers'] = 'Content-Type';
  }
  return out;
}

function jsonResult(status, body, headers, extra = {}) {
  return {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(headers),
      ...extra,
    },
    body,
  };
}

function pruneCache(cache) {
  const now = Date.now();
  for (const [key, entry] of cache) {
    if (entry.expires <= now) cache.delete(key);
  }
  while (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
}

function readCache(cache, key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expires <= Date.now()) {
    cache.delete(key);
    return null;
  }
  cache.delete(key);
  cache.set(key, entry);
  return entry.value;
}

function writeCache(cache, key, value, ttl) {
  cache.set(key, { value, expires: Date.now() + ttl });
  pruneCache(cache);
}

function rateLimited(ip) {
  const key = ip || 'unknown';
  const now = Date.now();
  let bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.start >= RATE_WINDOW_MS) {
    bucket = { start: now, count: 0 };
    rateBuckets.delete(key);
    rateBuckets.set(key, bucket);
    while (rateBuckets.size > RATE_MAX_CLIENTS) {
      rateBuckets.delete(rateBuckets.keys().next().value);
    }
  }
  bucket.count += 1;
  return bucket.count > RATE_LIMIT;
}

function parseCoord(raw, min, max) {
  if (raw == null) return null;
  const text = String(raw).trim();
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value < min || value > max) return null;
  return Math.round(value * 100) / 100 || 0;
}

const nowSec = () => Math.floor(Date.now() / 1000);
const utcDayStart = (unix) => Math.floor(unix / DAY_SEC) * DAY_SEC;

// One Call 4.0 starts at the current UTC day. West of Greenwich that can be
// tomorrow locally, so start a day early when the local date may lag behind.
// The 3 hour margin covers time zones that sit behind solar time.
function timelineStart(lon) {
  const now = nowSec();
  const earliestLocal = now + (lon / 15 - 3) * 3600;
  return Math.min(utcDayStart(now), utcDayStart(earliestLocal));
}

// Expire cached forecasts at local midnight so daily[0] stays today.
function weatherTtl(payload) {
  const offset = Number(payload?.timezone_offset) || 0;
  const intoDay = (((nowSec() + offset) % DAY_SEC) + DAY_SEC) % DAY_SEC;
  return Math.min(WEATHER_TTL_MS, (DAY_SEC - intoDay) * 1000);
}

function localDateKey(unix, timeZone, offsetSec) {
  if (timeZone) {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(unix * 1000));
    } catch {
      // Fall through to the offset-based date.
    }
  }
  return new Date((unix + (Number(offsetSec) || 0)) * 1000).toISOString().slice(0, 10);
}

function forecastDateKey(dt, timeZone, offsetSec) {
  if (Number(dt) % 86400 === 0) {
    return new Date(dt * 1000).toISOString().slice(0, 10);
  }
  return localDateKey(dt, timeZone, offsetSec);
}

function condition(entry) {
  const weather = entry?.weather?.[0] || {};
  return {
    icon: weather.icon || '',
    description: weather.main || '',
  };
}

function mapDailyEntry(entry) {
  const bits = condition(entry);
  return {
    dt: entry.dt,
    high: entry.temp?.max,
    low: entry.temp?.min,
    icon: bits.icon,
    description: bits.description,
  };
}

function startsAfterToday(payload) {
  const first = payload?.data?.[0];
  if (!Number.isFinite(first?.dt)) return false;
  const { timezone, timezone_offset: offset } = payload;
  return forecastDateKey(first.dt, timezone, offset) > localDateKey(nowSec(), timezone, offset);
}

function mapOneCall40(payload) {
  const days = Array.isArray(payload?.data) ? payload.data : [];
  const today = localDateKey(Math.floor(Date.now() / 1000), payload?.timezone, payload?.timezone_offset);
  const kept = days.filter(
    (entry) => forecastDateKey(entry.dt, payload?.timezone, payload?.timezone_offset) >= today,
  );
  const daily = kept.map(mapDailyEntry);
  if (!daily.length) return null;
  const todayEntry = kept.find(
    (entry) => forecastDateKey(entry.dt, payload?.timezone, payload?.timezone_offset) === today,
  ) || kept[0];
  const bits = condition(todayEntry);
  const temp = todayEntry?.temp?.day ?? todayEntry?.temp?.max;
  if (!Number.isFinite(temp)) return null;
  return {
    current: { temp, icon: bits.icon, description: bits.description },
    daily,
  };
}

function mapOneCall30(payload) {
  const days = Array.isArray(payload?.daily) ? payload.daily : [];
  const today = localDateKey(Math.floor(Date.now() / 1000), payload?.timezone, payload?.timezone_offset);
  const kept = days.filter(
    (entry) => forecastDateKey(entry.dt, payload?.timezone, payload?.timezone_offset) >= today,
  );
  const daily = kept.map(mapDailyEntry);
  const currentBits = condition(payload?.current);
  const temp = payload?.current?.temp;
  if (!Number.isFinite(temp) || !daily.length) return null;
  return {
    current: {
      temp,
      icon: currentBits.icon,
      description: currentBits.description,
    },
    daily,
  };
}

async function fetchJson(url, signal = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)) {
  const response = await fetch(url, { signal });
  const text = await response.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  return { ok: response.ok, status: response.status, data };
}

async function dedupe(key, factory) {
  if (inflight.has(key)) return inflight.get(key);
  const pending = factory().finally(() => {
    inflight.delete(key);
  });
  inflight.set(key, pending);
  return pending;
}

async function loadWeather(lat, lon, apiKey) {
  const cacheKey = `w:${lat}:${lon}`;
  const cached = readCache(weatherCache, cacheKey);
  if (cached) return cached;

  return dedupe(cacheKey, async () => {
    const again = readCache(weatherCache, cacheKey);
    if (again) return again;

    const signal = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
    const dailyUrl = new URL('https://api.openweathermap.org/data/4.0/onecall/timeline/1day');
    dailyUrl.searchParams.set('lat', String(lat));
    dailyUrl.searchParams.set('lon', String(lon));
    dailyUrl.searchParams.set('units', 'imperial');
    dailyUrl.searchParams.set('cnt', '10');
    dailyUrl.searchParams.set('start', String(timelineStart(lon)));
    dailyUrl.searchParams.set('appid', apiKey);

    let upstream = await fetchJson(dailyUrl, signal);
    if (upstream.ok && startsAfterToday(upstream.data)) {
      // Rare zones far behind solar time: fetch once more from the local date.
      const today = localDateKey(nowSec(), upstream.data.timezone, upstream.data.timezone_offset);
      dailyUrl.searchParams.set('start', String(Date.parse(`${today}T00:00:00Z`) / 1000));
      upstream = await fetchJson(dailyUrl, signal);
    }
    const forecast = upstream.ok ? mapOneCall40(upstream.data) : null;
    if (forecast) {
      writeCache(weatherCache, cacheKey, forecast, weatherTtl(upstream.data));
      return forecast;
    }
    // Both versions share one quota, so retrying on 3.0 would not help.
    if (upstream.status === 429) throw new Error('Weather request failed');

    const fallbackUrl = new URL('https://api.openweathermap.org/data/3.0/onecall');
    fallbackUrl.searchParams.set('lat', String(lat));
    fallbackUrl.searchParams.set('lon', String(lon));
    fallbackUrl.searchParams.set('exclude', 'minutely,hourly,alerts');
    fallbackUrl.searchParams.set('units', 'imperial');
    fallbackUrl.searchParams.set('appid', apiKey);

    const fallback = await fetchJson(fallbackUrl, signal);
    const mapped = fallback.ok ? mapOneCall30(fallback.data) : null;
    if (!mapped) {
      const error = new Error('Weather request failed');
      error.status = 502;
      throw error;
    }
    writeCache(weatherCache, cacheKey, mapped, weatherTtl(fallback.data));
    return mapped;
  });
}

async function loadGeocode(query, apiKey) {
  const cacheKey = `g:${query.toLowerCase()}`;
  const cached = readCache(geocodeCache, cacheKey);
  if (cached) return cached;

  return dedupe(cacheKey, async () => {
    const again = readCache(geocodeCache, cacheKey);
    if (again) return again;

    const upstreamUrl = new URL('https://api.openweathermap.org/geo/1.0/direct');
    upstreamUrl.searchParams.set('q', query);
    upstreamUrl.searchParams.set('limit', '5');
    upstreamUrl.searchParams.set('appid', apiKey);

    const upstream = await fetchJson(upstreamUrl);
    if (!upstream.ok || !Array.isArray(upstream.data)) {
      const error = new Error('Geocode request failed');
      error.status = 502;
      throw error;
    }

    const results = upstream.data.slice(0, 5).map((item) => ({
      name: item.name || '',
      state: item.state || '',
      country: item.country || '',
      lat: item.lat,
      lon: item.lon,
    }));
    const body = { results };
    writeCache(geocodeCache, cacheKey, body, GEOCODE_TTL_MS);
    return body;
  });
}

export function resetWeatherApiState() {
  weatherCache.clear();
  geocodeCache.clear();
  inflight.clear();
  rateBuckets.clear();
}

export async function handleWeatherApi(url, method, headers, clientIp, apiKey) {
  const cors = corsHeaders(headers);

  if (method === 'OPTIONS') {
    return {
      status: 204,
      headers: {
        ...cors,
        'Access-Control-Max-Age': '86400',
      },
      body: null,
    };
  }

  if (method !== 'GET') {
    return jsonResult(405, { error: 'Method not allowed' }, headers);
  }

  if (rateLimited(clientIp)) {
    return jsonResult(429, { error: 'Too many requests' }, headers);
  }

  if (!apiKey) {
    return jsonResult(503, { error: 'Weather is not configured' }, headers);
  }

  const path = url.pathname.replace(/\/+$/, '') || '/';

  try {
    if (path === '/api/weather') {
      const lat = parseCoord(url.searchParams.get('lat'), -90, 90);
      const lon = parseCoord(url.searchParams.get('lon'), -180, 180);
      if (lat == null || lon == null) {
        return jsonResult(400, { error: 'Invalid coordinates' }, headers);
      }
      const body = await loadWeather(lat, lon, apiKey);
      return jsonResult(200, body, headers, { 'Cache-Control': SUCCESS_CACHE_CONTROL });
    }

    if (path === '/api/geocode') {
      const query = String(url.searchParams.get('q') || '').trim();
      if (query.length < 2 || query.length > 80) {
        return jsonResult(400, { error: 'Invalid query' }, headers);
      }
      const body = await loadGeocode(query, apiKey);
      return jsonResult(200, body, headers, { 'Cache-Control': SUCCESS_CACHE_CONTROL });
    }

    return jsonResult(404, { error: 'Not found' }, headers);
  } catch {
    const error = path === '/api/geocode' ? 'Geocode request failed' : 'Weather request failed';
    return jsonResult(502, { error }, headers);
  }
}
