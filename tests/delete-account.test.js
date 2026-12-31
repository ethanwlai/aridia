// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  APPLE_REVOKE_URL,
  APPLE_TOKEN_URL,
  base64UrlToBytes,
  corsHeaders,
  createAppleClientSecret,
  decodeJwtPart,
  handleDeleteAccount,
  normalizePrivateKey,
  resolvePublishableKey,
  resolveSecretKey,
} from '../supabase/functions/delete-account/handler.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';

function pkcs8ToPem(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  const b64 = btoa(binary);
  const lines = b64.match(/.{1,64}/g).join('\n');
  return `-----BEGIN PRIVATE KEY-----\n${lines}\n-----END PRIVATE KEY-----`;
}

async function generateAppleKeyPair() {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  return { pair, pem: pkcs8ToPem(pkcs8) };
}

async function verifyClientSecret(jwt, publicKey) {
  const [headerPart, payloadPart, signaturePart] = jwt.split('.');
  const ok = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    publicKey,
    base64UrlToBytes(signaturePart),
    new TextEncoder().encode(`${headerPart}.${payloadPart}`),
  );
  return {
    ok,
    header: decodeJwtPart(headerPart),
    payload: decodeJwtPart(payloadPart),
  };
}

function appleUser(overrides = {}) {
  return {
    id: USER_ID,
    identities: [{ provider: 'apple' }],
    app_metadata: { provider: 'apple', providers: ['apple'] },
    ...overrides,
  };
}

function emailUser() {
  return {
    id: USER_ID,
    identities: [{ provider: 'email' }],
    app_metadata: { provider: 'email', providers: ['email'] },
  };
}

function request(method, { token, body, headers } = {}) {
  const init = { method, headers: { ...(headers || {}) } };
  if (token) init.headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  return new Request('https://example.supabase.co/functions/v1/delete-account', init);
}

function createDeps({
  user = emailUser(),
  getUserError = null,
  deleteError = null,
  env = {},
  fetchImpl,
  pem,
} = {}) {
  const deleted = [];
  const logs = [];
  const deps = {
    env: {
      APPLE_TEAM_ID: 'TEAMID1234',
      APPLE_KEY_ID: 'KEYID12345',
      APPLE_PRIVATE_KEY: pem || '',
      APPLE_CLIENT_ID: 'com.aridia.app',
      APPLE_WEB_CLIENT_ID: 'com.aridia.app.web',
      ...env,
    },
    createUserClient: () => ({
      auth: {
        getUser: async (jwt) => {
          if (!jwt || getUserError) return { data: { user: null }, error: getUserError || { message: 'invalid' } };
          return { data: { user }, error: null };
        },
      },
    }),
    createAdminClient: () => ({
      auth: {
        admin: {
          deleteUser: async (id) => {
            deleted.push(id);
            return { data: { user: null }, error: deleteError };
          },
        },
      },
    }),
    fetch: fetchImpl || (async () => new Response('{}', { status: 500 })),
    crypto,
    now: () => Date.now(),
    log: {
      warn: (message) => logs.push(['warn', message]),
      error: (message) => logs.push(['error', message]),
    },
  };
  return { deps, deleted, logs };
}

function formParams(init) {
  return Object.fromEntries(new URLSearchParams(init.body));
}

describe('delete-account keys and client secret', () => {
  it('prefers SUPABASE_SECRET_KEYS.default over the legacy service role key', () => {
    expect(resolveSecretKey({
      SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_default', billing: 'sb_secret_billing' }),
      SUPABASE_SERVICE_ROLE_KEY: 'legacy-service-role',
    })).toBe('sb_secret_default');
  });

  it('falls back to SUPABASE_SERVICE_ROLE_KEY', () => {
    expect(resolveSecretKey({ SUPABASE_SERVICE_ROLE_KEY: 'legacy-service-role' })).toBe('legacy-service-role');
  });

  it('reads publishable keys and the legacy anon key', () => {
    expect(resolvePublishableKey({
      SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: 'sb_publishable_default' }),
      SUPABASE_ANON_KEY: 'legacy-anon',
    })).toBe('sb_publishable_default');
    expect(resolvePublishableKey({ SUPABASE_ANON_KEY: 'legacy-anon' })).toBe('legacy-anon');
  });

  it('turns literal \\n sequences into PEM newlines', () => {
    expect(normalizePrivateKey('-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----'))
      .toBe('-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----');
  });

  it('signs a real P-256 client secret that verifies with WebCrypto', async () => {
    const { pair, pem } = await generateAppleKeyPair();
    const now = Date.UTC(2026, 11, 30, 12, 0, 0);
    const jwt = await createAppleClientSecret({
      teamId: 'TEAMID1234',
      keyId: 'KEYID12345',
      privateKey: pem.replace(/\n/g, '\\n'),
      clientId: 'com.aridia.app',
      crypto,
      now,
    });

    const verified = await verifyClientSecret(jwt, pair.publicKey);
    expect(verified.ok).toBe(true);
    expect(verified.header).toEqual({ alg: 'ES256', kid: 'KEYID12345' });
    expect(verified.payload.iss).toBe('TEAMID1234');
    expect(verified.payload.sub).toBe('com.aridia.app');
    expect(verified.payload.aud).toBe('https://appleid.apple.com');
    expect(verified.payload.iat).toBe(Math.floor(now / 1000));
    expect(verified.payload.exp).toBe(verified.payload.iat + 300);
    expect(verified.payload.exp - verified.payload.iat).toBeLessThanOrEqual(15777000);
  });
});

describe('delete-account handler', () => {
  it('answers CORS preflight for any origin', async () => {
    const { deps } = createDeps();
    const response = await handleDeleteAccount(request('OPTIONS'), deps);
    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('authorization');
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('x-client-info');
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('apikey');
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('content-type');
    expect(corsHeaders['Access-Control-Allow-Origin']).toBe('*');
  });

  it('rejects methods other than POST', async () => {
    const { deps, deleted } = createDeps();
    const response = await handleDeleteAccount(request('GET', { token: 'jwt' }), deps);
    expect(response.status).toBe(405);
    expect(await response.json()).toEqual({ error: 'Method not allowed', code: 'method_not_allowed' });
    expect(deleted).toEqual([]);
  });

  it('returns 401 when the JWT is missing or invalid', async () => {
    const missing = createDeps();
    const missingResponse = await handleDeleteAccount(request('POST', { body: {} }), missing.deps);
    expect(missingResponse.status).toBe(401);
    expect(await missingResponse.json()).toEqual({ error: 'Unauthorized', code: 'unauthorized' });

    const invalid = createDeps({ getUserError: { message: 'bad jwt' } });
    const invalidResponse = await handleDeleteAccount(request('POST', { token: 'nope', body: {} }), invalid.deps);
    expect(invalidResponse.status).toBe(401);
    expect(await invalidResponse.json()).toMatchObject({ code: 'unauthorized' });
    expect(invalid.deleted).toEqual([]);
  });

  it('deletes only the authenticated caller', async () => {
    const { deps, deleted } = createDeps({ user: emailUser() });
    const response = await handleDeleteAccount(
      request('POST', { token: 'user-jwt', body: { userId: OTHER_ID } }),
      deps,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true, appleRevoked: false });
    expect(deleted).toEqual([USER_ID]);
  });

  it('still deletes an Apple user when revocation is not configured', async () => {
    const { deps, deleted, logs } = createDeps({
      user: appleUser(),
      env: { APPLE_PRIVATE_KEY: '', APPLE_TEAM_ID: '', APPLE_KEY_ID: '', APPLE_CLIENT_ID: '' },
    });
    const response = await handleDeleteAccount(
      request('POST', {
        token: 'user-jwt',
        body: { appleAuthorizationCode: 'apple-code', appleClient: 'ios' },
      }),
      deps,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true, appleRevoked: false });
    expect(deleted).toEqual([USER_ID]);
    expect(logs.some((entry) => String(entry[1]).includes('not configured'))).toBe(true);
  });

  it('exchanges an iOS authorization code and revokes the refresh token', async () => {
    const { pair, pem } = await generateAppleKeyPair();
    const calls = [];
    const fetchImpl = vi.fn(async (url, init) => {
      const params = formParams(init);
      calls.push({ url, params });
      const verified = await verifyClientSecret(params.client_secret, pair.publicKey);
      expect(verified.ok).toBe(true);
      expect(verified.payload.sub).toBe('com.aridia.app');
      if (url === APPLE_TOKEN_URL) {
        expect(params).toMatchObject({
          client_id: 'com.aridia.app',
          code: 'ios-auth-code',
          grant_type: 'authorization_code',
        });
        return new Response(JSON.stringify({
          access_token: 'apple-access',
          refresh_token: 'apple-refresh',
          token_type: 'Bearer',
        }), { status: 200 });
      }
      if (url === APPLE_REVOKE_URL) {
        expect(params).toMatchObject({
          client_id: 'com.aridia.app',
          token: 'apple-refresh',
          token_type_hint: 'refresh_token',
        });
        return new Response('', { status: 200 });
      }
      return new Response('unexpected', { status: 500 });
    });

    const { deps, deleted } = createDeps({ user: appleUser(), fetchImpl, pem });
    const response = await handleDeleteAccount(
      request('POST', {
        token: 'user-jwt',
        body: { appleAuthorizationCode: 'ios-auth-code', appleClient: 'ios' },
      }),
      deps,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true, appleRevoked: true });
    expect(deleted).toEqual([USER_ID]);
    expect(calls.map((call) => call.url)).toEqual([APPLE_TOKEN_URL, APPLE_REVOKE_URL]);
  });

  it('revokes a web provider refresh token sent as appleAuthorizationCode', async () => {
    const { pair, pem } = await generateAppleKeyPair();
    const fetchImpl = vi.fn(async (url, init) => {
      const params = formParams(init);
      const verified = await verifyClientSecret(params.client_secret, pair.publicKey);
      expect(verified.ok).toBe(true);
      expect(url).toBe(APPLE_REVOKE_URL);
      expect(params).toMatchObject({
        client_id: 'com.aridia.app.web',
        token: 'web-provider-refresh',
        token_type_hint: 'refresh_token',
      });
      expect(verified.payload.sub).toBe('com.aridia.app.web');
      return new Response('', { status: 200 });
    });

    const { deps, deleted } = createDeps({ user: appleUser(), fetchImpl, pem });
    const response = await handleDeleteAccount(
      request('POST', {
        token: 'user-jwt',
        body: { appleAuthorizationCode: 'web-provider-refresh', appleClient: 'web' },
      }),
      deps,
    );
    expect(await response.json()).toEqual({ deleted: true, appleRevoked: true });
    expect(deleted).toEqual([USER_ID]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('revokes appleRefreshToken directly', async () => {
    const { pem } = await generateAppleKeyPair();
    const fetchImpl = vi.fn(async (url, init) => {
      const params = formParams(init);
      expect(url).toBe(APPLE_REVOKE_URL);
      expect(params.token).toBe('direct-refresh');
      expect(params.token_type_hint).toBe('refresh_token');
      return new Response('', { status: 200 });
    });
    const { deps } = createDeps({ user: appleUser(), fetchImpl, pem });
    const response = await handleDeleteAccount(
      request('POST', {
        token: 'user-jwt',
        body: { appleRefreshToken: 'direct-refresh', appleClient: 'web' },
      }),
      deps,
    );
    expect(await response.json()).toEqual({ deleted: true, appleRevoked: true });
  });

  it('deletes the account when Apple revocation fails', async () => {
    const { pem } = await generateAppleKeyPair();
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }));
    const { deps, deleted, logs } = createDeps({ user: appleUser(), fetchImpl, pem });
    const response = await handleDeleteAccount(
      request('POST', {
        token: 'user-jwt',
        body: { appleAuthorizationCode: 'expired-code', appleClient: 'ios' },
      }),
      deps,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true, appleRevoked: false });
    expect(deleted).toEqual([USER_ID]);
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.every((entry) => !String(entry[1]).includes('expired-code'))).toBe(true);
  });

  it('returns 500 when admin deletion fails', async () => {
    const { deps } = createDeps({ deleteError: { message: 'boom' } });
    const response = await handleDeleteAccount(request('POST', { token: 'user-jwt', body: {} }), deps);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Could not delete account', code: 'delete_failed' });
  });
});
