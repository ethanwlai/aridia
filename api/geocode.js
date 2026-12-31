import { handleWeatherApi } from './_lib/weather.mjs';

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0].trim();
  if (Array.isArray(forwarded) && forwarded[0]) return String(forwarded[0]).split(',')[0].trim();
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  return req.socket?.remoteAddress || '';
}

function requestUrl(req) {
  const host = req.headers.host || 'localhost';
  return new URL(req.url || '/', `http://${host}`);
}

export default async function handler(req, res) {
  const result = await handleWeatherApi(
    requestUrl(req),
    req.method,
    req.headers,
    clientIp(req),
    process.env.OPENWEATHER_API_KEY,
  );
  res.statusCode = result.status;
  for (const [key, value] of Object.entries(result.headers || {})) {
    if (value != null) res.setHeader(key, value);
  }
  if (result.body == null || result.status === 204) {
    res.end();
    return;
  }
  res.end(typeof result.body === 'string' ? result.body : JSON.stringify(result.body));
}
