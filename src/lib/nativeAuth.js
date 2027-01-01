import { Capacitor } from '@capacitor/core';
import { APP_ID, APPLE_REDIRECT_URL, APPLE_SERVICES_ID, UNIVERSAL_LINK_DOMAIN } from './platform';
import { readAuthCallbackParams } from './authErrors';

const EMAIL_PATHS = ['/auth/confirm', '/reset-password'];

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function createNonce() {
  const raw = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return { raw, hashed: toHex(new Uint8Array(digest)) };
}

export function canceledError() {
  return Object.assign(new Error('Sign-in was canceled.'), { code: 'canceled' });
}

export async function requestAppleCredential({ scopes = ['EMAIL', 'FULL_NAME'] } = {}) {
  const { AppleSignIn } = await import('@capawesome/capacitor-apple-sign-in');
  const nonce = await createNonce();
  try {
    if (Capacitor.getPlatform() !== 'ios') {
      if (!APPLE_SERVICES_ID) throw new Error('Sign in with Apple is not configured for this app.');
      await AppleSignIn.initialize({ clientId: APPLE_SERVICES_ID });
    }
    const result = await AppleSignIn.signIn({
      scopes,
      nonce: nonce.hashed,
      ...(Capacitor.getPlatform() !== 'ios' ? { redirectUrl: APPLE_REDIRECT_URL } : {}),
    });
    return { ...result, rawNonce: nonce.raw };
  } catch (err) {
    if (err?.code === 'SIGN_IN_CANCELED' || /cancel/i.test(err?.message || '')) throw canceledError();
    throw err;
  }
}

export function appleFullName(credential) {
  return [credential?.givenName, credential?.familyName].filter(Boolean).join(' ').trim();
}

/** Classifies a URL that opened the app. Returns null for anything unexpected. */
export function parseDeepLink(rawUrl, { appId = APP_ID, domain = UNIVERSAL_LINK_DOMAIN } = {}) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  const params = readAuthCallbackParams(url);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  const base = {
    ...params,
    accessToken: hash.get('access_token') || '',
    refreshToken: hash.get('refresh_token') || '',
  };

  if (url.protocol === `${appId.toLowerCase()}:`) {
    const path = `/${url.host}${url.pathname}`.replace(/\/+$/, '');
    return path === '/auth/callback' ? { kind: 'oauth', ...base } : null;
  }

  if (domain && url.protocol === 'https:' && url.host === domain && EMAIL_PATHS.includes(url.pathname)) {
    const query = new URLSearchParams(url.search);
    query.delete('source');
    return { kind: 'email', path: url.pathname, query, ...base };
  }
  return null;
}

function errorQuery(link) {
  const query = new URLSearchParams();
  if (link.error) query.set('error', link.error);
  if (link.errorCode) query.set('error_code', link.errorCode);
  if (link.errorDescription) query.set('error_description', link.errorDescription);
  return query;
}

/**
 * Completes auth for a deep link and returns the in-app route to open.
 * `flowId` ties an OAuth callback to the sign-in this app started.
 */
export async function completeDeepLink(link, client, { flowId, onRecovery } = {}) {
  const failed = Boolean(link.error || link.errorCode || link.errorDescription);

  if (link.kind === 'oauth') {
    if (failed) throw Object.assign(new Error(link.errorDescription || 'Sign-in failed.'), { code: link.errorCode });
    if (!link.code) throw new Error('Sign-in could not be completed. Please try again.');
    const { error } = await client.auth.exchangeCodeForSession(link.code, flowId ? { flowId } : undefined);
    if (error) throw error;
    return '/';
  }

  const route = (query) => {
    const text = query.toString();
    return text ? `${link.path}?${text}` : link.path;
  };
  if (failed) return route(errorQuery(link));
  if (link.tokenHash) return route(link.query);

  let error = null;
  if (link.code) {
    ({ error } = await client.auth.exchangeCodeForSession(link.code));
  } else if (link.accessToken && link.refreshToken) {
    ({ error } = await client.auth.setSession({ access_token: link.accessToken, refresh_token: link.refreshToken }));
  } else {
    return link.path;
  }
  if (error) {
    return route(errorQuery({ error: 'access_denied', errorCode: error.code || 'otp_expired', errorDescription: error.message }));
  }
  if (link.path === '/reset-password' || link.type === 'recovery') {
    onRecovery?.();
    return '/reset-password';
  }
  return '/auth/confirm';
}
