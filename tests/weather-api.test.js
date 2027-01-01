// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleWeatherApi, resetWeatherApiState } from '../api/_lib/weather.mjs';

const KEY = 'test-key';

function utcMidnight(offsetDays = 0) {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays) / 1000;
}

function daily40(days = 10, firstDay = 0) {
  return {
    lat: 40.71,
    lon: -74.01,
    timezone: 'America/New_York',
    timezone_offset: -18000,
    data: Array.from({ length: days }, (_, index) => ({
      dt: utcMidnight(firstDay + index),
      temp: { day: 40 + index, min: 30 + index, max: 50 + index },
      weather: [{ main: 'Clear', description: 'clear sky', icon: '01d' }],
    })),
  };
}

function daily30() {
  const today = Math.floor(Date.now() / 1000);
  return {
    timezone: 'America/New_York',
    timezone_offset: -18000,
    current: {
      temp: 39.5,
      weather: [{ main: 'Clouds', description: 'few clouds', icon: '02d' }],
    },
    daily: Array.from({ length: 8 }, (_, index) => ({
      dt: today + index * 86400,
      temp: { min: 31 + index, max: 48 + index },
      weather: [{ main: 'Rain', description: 'light rain', icon: '10d' }],
    })),
  };
}

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  };
}

async function call(path, { method = 'GET', headers = {}, ip = '203.0.113.10', key = KEY } = {}) {
  return handleWeatherApi(new URL(path, 'http://localhost'), method, headers, ip, key);
}

beforeEach(() => {
  resetWeatherApiState();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-30T18:00:00Z'));
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('weather api', () => {
  it('rejects missing coordinates instead of treating null as 0', async () => {
    const missingLat = await call('/api/weather?lon=-74.01');
    const emptyLat = await call('/api/weather?lat=&lon=-74.01');
    expect(missingLat.status).toBe(400);
    expect(emptyLat.status).toBe(400);
    expect(missingLat.body).toEqual({ error: 'Invalid coordinates' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('returns Fahrenheit weather from the One Call 4.0 daily timeline', async () => {
    fetch.mockResolvedValueOnce(jsonResponse(200, daily40()));
    const result = await call('/api/weather?lat=40.7128&lon=-74.0060', {
      headers: { Origin: 'capacitor://localhost' },
    });

    expect(result.status).toBe(200);
    expect(result.headers['Cache-Control']).toBe('public, s-maxage=1800, stale-while-revalidate=600');
    expect(result.headers['Access-Control-Allow-Origin']).toBe('capacitor://localhost');
    expect(result.headers.Vary).toBe('Origin');
    expect(result.body.current).toEqual({ temp: 40, icon: '01d', description: 'Clear' });
    expect(result.body.daily.length).toBeGreaterThanOrEqual(8);
    expect(result.body.daily[0]).toEqual({
      dt: utcMidnight(0),
      high: 50,
      low: 30,
      icon: '01d',
      description: 'Clear',
    });

    const upstream = new URL(fetch.mock.calls[0][0]);
    expect(upstream.origin + upstream.pathname).toBe('https://api.openweathermap.org/data/4.0/onecall/timeline/1day');
    expect(upstream.searchParams.get('lat')).toBe('40.71');
    expect(upstream.searchParams.get('lon')).toBe('-74.01');
    expect(upstream.searchParams.get('units')).toBe('imperial');
    expect(upstream.searchParams.get('appid')).toBe(KEY);
  });

  it('starts at local today when the UTC date is already tomorrow', async () => {
    vi.setSystemTime(new Date('2026-12-31T02:00:00Z')); // 9pm Dec 30 in New York
    fetch.mockResolvedValueOnce(jsonResponse(200, daily40(10, -1)));
    const result = await call('/api/weather?lat=40.71&lon=-74.01');

    const upstream = new URL(fetch.mock.calls[0][0]);
    expect(Number(upstream.searchParams.get('start'))).toBe(utcMidnight(-1));
    expect(result.body.daily[0].dt).toBe(utcMidnight(-1));
    expect(result.body.daily).toHaveLength(10);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('drops days before local today', async () => {
    fetch.mockResolvedValueOnce(jsonResponse(200, daily40(10, -1)));
    const result = await call('/api/weather?lat=40.71&lon=-74.01');
    expect(result.body.daily[0].dt).toBe(utcMidnight(0));
    expect(result.body.current.temp).toBe(41);
  });

  it('refetches once if the timeline still begins after local today', async () => {
    fetch
      .mockResolvedValueOnce(jsonResponse(200, daily40(10, 1)))
      .mockResolvedValueOnce(jsonResponse(200, daily40()));
    const result = await call('/api/weather?lat=40.71&lon=-74.01');
    expect(result.body.daily[0].dt).toBe(utcMidnight(0));
    expect(Number(new URL(fetch.mock.calls[1][0]).searchParams.get('start'))).toBe(utcMidnight(0));
  });

  it('expires cached weather after 30 minutes', async () => {
    fetch.mockImplementation(async () => jsonResponse(200, daily40()));
    await call('/api/weather?lat=40.71&lon=-74.01');
    vi.setSystemTime(Date.now() + 29 * 60 * 1000);
    await call('/api/weather?lat=40.71&lon=-74.01');
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 2 * 60 * 1000);
    await call('/api/weather?lat=40.71&lon=-74.01');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('caches weather and dedupes in-flight requests', async () => {
    let resolveFetch;
    fetch.mockImplementationOnce(() => new Promise((resolve) => {
      resolveFetch = resolve;
    }));

    const first = call('/api/weather?lat=40.71&lon=-74.01', { ip: '203.0.113.11' });
    const second = call('/api/weather?lat=40.71&lon=-74.01', { ip: '203.0.113.12' });
    resolveFetch(jsonResponse(200, daily40()));
    const [a, b] = await Promise.all([first, second]);
    expect(a.body).toEqual(b.body);
    expect(fetch).toHaveBeenCalledTimes(1);

    const third = await call('/api/weather?lat=40.71&lon=-74.01', { ip: '203.0.113.13' });
    expect(third.status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to One Call 3.0 when 4.0 is unavailable', async () => {
    fetch
      .mockResolvedValueOnce(jsonResponse(401, { cod: 401, message: 'Invalid API key' }))
      .mockResolvedValueOnce(jsonResponse(200, daily30()));

    const result = await call('/api/weather?lat=35.68&lon=139.69', { ip: '203.0.113.14' });
    expect(result.status).toBe(200);
    expect(result.body.current).toEqual({ temp: 39.5, icon: '02d', description: 'Clouds' });
    expect(result.body.daily).toHaveLength(8);
    expect(String(fetch.mock.calls[1][0])).toContain('/data/3.0/onecall');
  });

  it('does not forward upstream error bodies or the API key', async () => {
    fetch
      .mockResolvedValueOnce(jsonResponse(500, { message: `secret ${KEY}` }))
      .mockResolvedValueOnce(jsonResponse(500, { message: `secret ${KEY}` }));

    const result = await call('/api/weather?lat=1&lon=2', { ip: '203.0.113.15' });
    expect(result.status).toBe(502);
    expect(result.body).toEqual({ error: 'Weather request failed' });
    expect(JSON.stringify(result.body)).not.toContain(KEY);
  });
});

describe('geocode api', () => {
  it('rejects short queries and returns mapped results', async () => {
    const tooShort = await call('/api/geocode?q=a');
    expect(tooShort.status).toBe(400);

    fetch.mockResolvedValueOnce(jsonResponse(200, [
      { name: 'Seattle', state: 'Washington', country: 'US', lat: 47.6, lon: -122.3, extra: true },
    ]));
    const result = await call('/api/geocode?q=Seattle', {
      headers: { origin: 'https://aridia.vercel.app' },
    });
    expect(result.status).toBe(200);
    expect(result.body).toEqual({
      results: [{ name: 'Seattle', state: 'Washington', country: 'US', lat: 47.6, lon: -122.3 }],
    });
    expect(result.headers['Access-Control-Allow-Origin']).toBe('https://aridia.vercel.app');

    const upstream = new URL(fetch.mock.calls[0][0]);
    expect(upstream.origin + upstream.pathname).toBe('https://api.openweathermap.org/geo/1.0/direct');
    expect(upstream.searchParams.get('q')).toBe('Seattle');
    expect(upstream.searchParams.get('limit')).toBe('5');
  });
});

describe('shared api behavior', () => {
  it('handles CORS preflight and rejects other methods', async () => {
    const options = await call('/api/weather', {
      method: 'OPTIONS',
      headers: { Origin: 'capacitor://localhost' },
    });
    expect(options.status).toBe(204);
    expect(options.headers['Access-Control-Allow-Origin']).toBe('capacitor://localhost');

    const posted = await call('/api/weather?lat=1&lon=2', { method: 'POST' });
    expect(posted.status).toBe(405);
  });

  it('allows configured origins only', async () => {
    vi.stubEnv('ALLOWED_ORIGINS', 'https://one.example, https://two.example');
    const allowed = await call('/api/weather', { method: 'OPTIONS', headers: { origin: 'https://two.example' } });
    const denied = await call('/api/weather', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } });
    vi.unstubAllEnvs();
    expect(allowed.headers['Access-Control-Allow-Origin']).toBe('https://two.example');
    expect(denied.headers['Access-Control-Allow-Origin']).toBeUndefined();
    expect(denied.headers.Vary).toBe('Origin');
  });

  it('allows the Android WebView origin', async () => {
    const result = await call('/api/weather', {
      method: 'OPTIONS',
      headers: { Origin: 'https://localhost' },
    });
    expect(result.status).toBe(204);
    expect(result.headers['Access-Control-Allow-Origin']).toBe('https://localhost');
  });

  it('rate limits a client after 60 requests in a minute', async () => {
    fetch.mockResolvedValue(jsonResponse(200, daily40()));
    let last;
    for (let i = 0; i < 61; i += 1) {
      last = await call('/api/weather?lat=10&lon=10', { ip: '198.51.100.20' });
    }
    expect(last.status).toBe(429);
    expect(last.body).toEqual({ error: 'Too many requests' });
  });
});
