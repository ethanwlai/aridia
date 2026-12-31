// Plain JS delete-account handler. No Deno APIs or remote imports so vitest can load it.

export const APPLE_TOKEN_URL = 'https://appleid.apple.com/auth/token';
export const APPLE_REVOKE_URL = 'https://appleid.apple.com/auth/revoke';
export const APPLE_AUDIENCE = 'https://appleid.apple.com';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const CLIENT_SECRET_TTL_SECONDS = 300;

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function parseNamedKeys(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function firstNamedKey(map) {
  if (!map || typeof map !== 'object') return '';
  if (typeof map.default === 'string' && map.default) return map.default;
  const value = Object.values(map).find((entry) => typeof entry === 'string' && entry);
  return value || '';
}

export function resolveSecretKey(env = {}) {
  const named = firstNamedKey(parseNamedKeys(env.SUPABASE_SECRET_KEYS));
  if (named) return named;
  if (env.SUPABASE_SECRET_KEY) return env.SUPABASE_SECRET_KEY;
  return env.SUPABASE_SERVICE_ROLE_KEY || '';
}

export function resolvePublishableKey(env = {}) {
  const named = firstNamedKey(parseNamedKeys(env.SUPABASE_PUBLISHABLE_KEYS));
  if (named) return named;
  if (env.SUPABASE_PUBLISHABLE_KEY) return env.SUPABASE_PUBLISHABLE_KEY;
  return env.SUPABASE_ANON_KEY || '';
}

export function normalizePrivateKey(raw) {
  if (!raw) return '';
  return String(raw).trim().replace(/\\n/g, '\n');
}

export function pemToPkcs8(pem) {
  const body = normalizePrivateKey(pem)
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '');
  if (!body) throw new Error('Apple private key is empty');
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function bytesToBase64Url(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < arr.length; i += 1) binary += String.fromCharCode(arr[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(value) {
  const padded = String(value).replace(/-/g, '+').replace(/_/g, '/');
  const pad = padded.length % 4 === 0 ? '' : '='.repeat(4 - (padded.length % 4));
  const binary = atob(padded + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function encodeJsonPart(value) {
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(value)));
}

export function decodeJwtPart(part) {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(part)));
}

export async function createAppleClientSecret({
  teamId,
  keyId,
  privateKey,
  clientId,
  crypto: cryptoImpl = globalThis.crypto,
  now = Date.now(),
  ttlSeconds = CLIENT_SECRET_TTL_SECONDS,
} = {}) {
  const key = await cryptoImpl.subtle.importKey(
    'pkcs8',
    pemToPkcs8(privateKey),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const iat = Math.floor(now / 1000);
  const header = { alg: 'ES256', kid: keyId };
  const payload = {
    iss: teamId,
    iat,
    exp: iat + ttlSeconds,
    aud: APPLE_AUDIENCE,
    sub: clientId,
  };
  const signingInput = `${encodeJsonPart(header)}.${encodeJsonPart(payload)}`;
  const signature = await cryptoImpl.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(signingInput),
  );
  return `${signingInput}.${bytesToBase64Url(signature)}`;
}

export function hasAppleIdentity(user) {
  if (!user) return false;
  const identities = Array.isArray(user.identities) ? user.identities : [];
  if (identities.some((identity) => identity?.provider === 'apple')) return true;
  if (user.app_metadata?.provider === 'apple') return true;
  const providers = user.app_metadata?.providers;
  return Array.isArray(providers) && providers.includes('apple');
}

export function resolveAppleClientId(env = {}, appleClient) {
  if (appleClient === 'web') return env.APPLE_WEB_CLIENT_ID || '';
  return env.APPLE_CLIENT_ID || '';
}

export function appleSecretsConfigured(env = {}, appleClient) {
  return Boolean(
    env.APPLE_TEAM_ID &&
      env.APPLE_KEY_ID &&
      env.APPLE_PRIVATE_KEY &&
      resolveAppleClientId(env, appleClient),
  );
}

export function bearerToken(request) {
  const header = request.headers.get('Authorization') || '';
  const match = header.match(/^Bearer\s+(\S+)/i);
  return match ? match[1] : '';
}

export function sanitizeLogMessage(value) {
  const text = value instanceof Error ? value.message : String(value ?? 'unknown error');
  return text
    .replace(/-----BEGIN [\s\S]*?-----END [^-]+-----/g, '[redacted-key]')
    .replace(/[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/g, '[redacted-jwt]')
    .replace(/[A-Za-z0-9._~+/=-]{24,}/g, '[redacted]')
    .slice(0, 240);
}

async function readJsonBody(request) {
  try {
    const text = await request.text();
    if (!text) return {};
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function asTrimmedString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

async function postAppleForm(fetchImpl, url, params) {
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  });
  const text = await response.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  return { ok: response.ok, status: response.status, json };
}

async function exchangeAppleCode(fetchImpl, { clientId, clientSecret, code }) {
  return postAppleForm(fetchImpl, APPLE_TOKEN_URL, {
    client_id: clientId,
    client_secret: clientSecret,
    code,
    grant_type: 'authorization_code',
  });
}

async function revokeAppleToken(fetchImpl, { clientId, clientSecret, token, hint }) {
  const result = await postAppleForm(fetchImpl, APPLE_REVOKE_URL, {
    client_id: clientId,
    client_secret: clientSecret,
    token,
    token_type_hint: hint,
  });
  return result.ok;
}

async function revokeFromAuthorizationCode(fetchImpl, { clientId, clientSecret, code, log }) {
  const exchanged = await exchangeAppleCode(fetchImpl, { clientId, clientSecret, code });
  if (!exchanged.ok) {
    log?.warn?.(`Apple authorization code exchange failed (${exchanged.status})`);
    return false;
  }
  const refreshToken = exchanged.json?.refresh_token;
  const accessToken = exchanged.json?.access_token;
  if (refreshToken) {
    const revoked = await revokeAppleToken(fetchImpl, {
      clientId,
      clientSecret,
      token: refreshToken,
      hint: 'refresh_token',
    });
    if (!revoked) log?.warn?.('Apple refresh token revocation failed');
    return revoked;
  }
  if (accessToken) {
    const revoked = await revokeAppleToken(fetchImpl, {
      clientId,
      clientSecret,
      token: accessToken,
      hint: 'access_token',
    });
    if (!revoked) log?.warn?.('Apple access token revocation failed');
    return revoked;
  }
  log?.warn?.('Apple token exchange returned no revocable token');
  return false;
}

export async function revokeAppleAuthorization(user, body, deps) {
  const env = deps.env || {};
  const log = deps.log;
  const fetchImpl = deps.fetch || globalThis.fetch;
  const cryptoImpl = deps.crypto || globalThis.crypto;
  const now = typeof deps.now === 'function' ? deps.now() : Date.now();

  if (!hasAppleIdentity(user)) return false;

  const appleClient = body?.appleClient === 'web' ? 'web' : 'ios';
  const refreshToken = asTrimmedString(body?.appleRefreshToken);
  const authorizationCode = asTrimmedString(body?.appleAuthorizationCode);

  if (!refreshToken && !authorizationCode) return false;

  if (!appleSecretsConfigured(env, appleClient)) {
    log?.warn?.('Apple revocation skipped: Sign in with Apple secrets are not configured');
    return false;
  }

  try {
    const clientId = resolveAppleClientId(env, appleClient);
    const clientSecret = await createAppleClientSecret({
      teamId: env.APPLE_TEAM_ID,
      keyId: env.APPLE_KEY_ID,
      privateKey: env.APPLE_PRIVATE_KEY,
      clientId,
      crypto: cryptoImpl,
      now,
    });

    if (refreshToken) {
      const revoked = await revokeAppleToken(fetchImpl, {
        clientId,
        clientSecret,
        token: refreshToken,
        hint: 'refresh_token',
      });
      if (!revoked) log?.warn?.('Apple refresh token revocation failed');
      return revoked;
    }

    // Web Sign in with Apple through Supabase exposes Apple's refresh token as
    // session.provider_refresh_token. Clients may send that value as
    // appleAuthorizationCode when appleClient is "web".
    if (appleClient === 'web') {
      const revokedAsRefresh = await revokeAppleToken(fetchImpl, {
        clientId,
        clientSecret,
        token: authorizationCode,
        hint: 'refresh_token',
      });
      if (revokedAsRefresh) return true;
    }

    return revokeFromAuthorizationCode(fetchImpl, {
      clientId,
      clientSecret,
      code: authorizationCode,
      log,
    });
  } catch (error) {
    log?.warn?.(`Apple revocation failed: ${sanitizeLogMessage(error)}`);
    return false;
  }
}

export async function handleDeleteAccount(request, deps) {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed', code: 'method_not_allowed' }, 405);
  }

  const jwt = bearerToken(request);
  if (!jwt) {
    return jsonResponse({ error: 'Unauthorized', code: 'unauthorized' }, 401);
  }

  try {
    const userClient = deps.createUserClient(jwt);
    const { data, error } = await userClient.auth.getUser(jwt);
    const user = data?.user;
    if (error || !user?.id) {
      return jsonResponse({ error: 'Unauthorized', code: 'unauthorized' }, 401);
    }

    const body = await readJsonBody(request);

    let appleRevoked = false;
    try {
      appleRevoked = await revokeAppleAuthorization(user, body, deps);
    } catch (revokeError) {
      deps.log?.warn?.(`Apple revocation failed: ${sanitizeLogMessage(revokeError)}`);
      appleRevoked = false;
    }

    const admin = deps.createAdminClient();
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError) {
      deps.log?.error?.('Failed to delete the authenticated user');
      return jsonResponse({ error: 'Could not delete account', code: 'delete_failed' }, 500);
    }

    return jsonResponse({ deleted: true, appleRevoked: Boolean(appleRevoked) }, 200);
  } catch (error) {
    deps.log?.error?.(`delete-account failed: ${sanitizeLogMessage(error)}`);
    return jsonResponse({ error: 'Internal server error', code: 'internal_error' }, 500);
  }
}
