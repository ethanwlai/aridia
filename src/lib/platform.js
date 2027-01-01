import { Capacitor } from '@capacitor/core';
import appConfig from '../../app.config.json';

const env = import.meta.env;

export const APP_ID = appConfig.appId;
export const APP_NAME = appConfig.appName;
export const SITE_URL = (env.VITE_SITE_URL || appConfig.siteUrl).replace(/\/+$/, '');
export const UNIVERSAL_LINK_DOMAIN = (env.VITE_UNIVERSAL_LINK_DOMAIN || '').trim();
export const SUPPORT_EMAIL = (env.VITE_SUPPORT_EMAIL || '').trim();
export const DEVELOPER_NAME = (env.VITE_DEVELOPER_NAME || '').trim();
export const SENTRY_DSN = (env.VITE_SENTRY_DSN || '').trim();
export const APPLE_WEB_SIGNIN = env.VITE_APPLE_WEB_SIGNIN === '1';
export const APPLE_ANDROID_SIGNIN = env.VITE_APPLE_ANDROID_SIGNIN === '1';
export const APPLE_SERVICES_ID = (env.VITE_APPLE_SERVICES_ID || '').trim();
export const APPLE_REDIRECT_URL = (env.VITE_APPLE_REDIRECT_URL || `${SITE_URL}/`).trim();
export const SCREENSHOT_MODE = env.VITE_SCREENSHOT_MODE === '1';

/** True inside a Capacitor iOS or Android shell. */
export function isNative() {
  return Capacitor.isNativePlatform();
}

export function nativePlatform() {
  return Capacitor.getPlatform();
}

/** True when the app-style interface should render. `?native=1` previews it in development. */
export function isAppShell() {
  if (isNative() || SCREENSHOT_MODE) return true;
  if (!env.DEV || typeof window === 'undefined') return false;
  try {
    const flag = new URLSearchParams(window.location.search).get('native');
    if (flag === '1') sessionStorage.setItem('aridia-preview-native', '1');
    if (flag === '0') sessionStorage.removeItem('aridia-preview-native');
    return sessionStorage.getItem('aridia-preview-native') === '1';
  } catch {
    return false;
  }
}

export function appleSignInAvailable() {
  if (!isNative()) return isAppShell() || APPLE_WEB_SIGNIN;
  if (nativePlatform() === 'android') return APPLE_ANDROID_SIGNIN && Boolean(APPLE_SERVICES_ID);
  return true;
}

export function apiUrl(path) {
  return isNative() ? `${SITE_URL}${path}` : path;
}

/** Where email links land. Inside the app they must point at a real website. */
export function emailLinkUrl(path) {
  if (!isNative()) return `${window.location.origin}${path}`;
  const origin = UNIVERSAL_LINK_DOMAIN ? `https://${UNIVERSAL_LINK_DOMAIN}` : SITE_URL;
  return `${origin}${path}?source=app`;
}

export function oauthCallbackUrl() {
  return isNative() ? `${APP_ID}://auth/callback` : `${window.location.origin}/`;
}

export async function openExternal(url) {
  if (isNative() && /^https?:/.test(url)) {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url, presentationStyle: 'popover' });
    return;
  }
  if (url.startsWith('mailto:')) {
    window.location.href = url;
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
