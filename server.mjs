import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleWeatherApi } from './api/_lib/weather.mjs';
import { appSiteAssociation } from './api/_lib/appSiteAssociation.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const dist = join(root, 'dist');
const port = Number(process.env.PORT) || 4173;

function loadEnvFile(name) {
  const path = join(root, name);
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile('.env');
loadEnvFile('.env.local');

const types = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0].trim();
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  return req.socket?.remoteAddress || '';
}

async function sendApi(req, res, url) {
  const result = await handleWeatherApi(
    url,
    req.method,
    req.headers,
    clientIp(req),
    process.env.OPENWEATHER_API_KEY,
  );
  res.writeHead(result.status, result.headers || { 'Content-Type': 'application/json' });
  if (result.body == null || result.status === 204) {
    res.end();
    return;
  }
  res.end(typeof result.body === 'string' ? result.body : JSON.stringify(result.body));
}

async function sendAppSiteAssociation(res) {
  const generated = appSiteAssociation(process.env);
  if (generated) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(generated));
    return;
  }
  const candidates = [
    join(dist, '.well-known', 'apple-app-site-association'),
    join(root, 'public', '.well-known', 'apple-app-site-association'),
    join(root, '.well-known', 'apple-app-site-association'),
  ];
  for (const filePath of candidates) {
    if (!existsSync(filePath)) continue;
    const body = await readFile(filePath);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(body);
    return;
  }
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
}

createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${port}`);
  if (url.pathname === '/api/weather' || url.pathname === '/api/geocode') {
    await sendApi(req, res, url);
    return;
  }
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
    return;
  }
  if (url.pathname === '/.well-known/apple-app-site-association') {
    await sendAppSiteAssociation(res);
    return;
  }

  const relative = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
  const filePath = resolve(dist, relative);
  if (!filePath.startsWith(resolve(dist))) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  try {
    const body = await readFile(existsSync(filePath) ? filePath : join(dist, 'index.html'));
    const type = types[extname(existsSync(filePath) ? filePath : 'index.html')] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
}).listen(port, () => {
  console.log(`Aridia listening on http://localhost:${port}`);
});
