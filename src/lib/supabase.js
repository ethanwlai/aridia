import { createClient } from '@supabase/supabase-js';
import { SecureStorage } from '@capgo/capacitor-secure-storage';
import { isNative, UNIVERSAL_LINK_DOMAIN } from './platform';
import { storage } from './storage';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && anonKey);

const native = isNative();
const KEYCHAIN_PREFIX = 'aridia-auth.';
const INSTALLED_KEY = 'aridia-installed';

export const AUTH_STORAGE_KEY = isSupabaseConfigured
  ? `sb-${new URL(url).hostname.split('.')[0]}-auth-token`
  : '';

// Native secure storage (iOS Keychain, Android Keystore) can survive an uninstall.
// Drop leftover session keys on a fresh install.
let keychainReady = null;
function prepareKeychain() {
  if (!keychainReady) {
    keychainReady = (async () => {
      if (storage.getItem(INSTALLED_KEY)) return;
      await SecureStorage.clear({ prefix: KEYCHAIN_PREFIX });
      storage.setItem(INSTALLED_KEY, '1');
    })().catch((err) => console.error('Secure storage setup failed', err));
  }
  return keychainReady;
}

const keychainStorage = {
  async getItem(key) {
    await prepareKeychain();
    const { value } = await SecureStorage.get({ key, prefix: KEYCHAIN_PREFIX });
    return value ?? null;
  },
  async setItem(key, value) {
    await prepareKeychain();
    await SecureStorage.set({ key, value, prefix: KEYCHAIN_PREFIX, accessibility: 'afterFirstUnlockThisDeviceOnly' });
  },
  async removeItem(key) {
    await prepareKeychain();
    await SecureStorage.remove({ key, prefix: KEYCHAIN_PREFIX });
  },
};

const webStorage = {
  getItem: async (key) => localStorage.getItem(key),
  setItem: async (key, value) => localStorage.setItem(key, value),
  removeItem: async (key) => localStorage.removeItem(key),
};

const authStorage = native ? keychainStorage : webStorage;

export const supabase = isSupabaseConfigured
  ? createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        storageKey: AUTH_STORAGE_KEY,
        ...(native
          ? { storage: keychainStorage, flowType: 'pkce', detectSessionInUrl: false }
          : { detectSessionInUrl: true }),
      },
    })
  : null;

// Email links from the app usually open in Safari, which has no PKCE verifier.
// Request them with the implicit flow unless universal links bring them back here.
let implicitEmailClient = null;
export function emailAuthClient() {
  if (!supabase || !native || UNIVERSAL_LINK_DOMAIN) return supabase?.auth;
  if (!implicitEmailClient) {
    implicitEmailClient = createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        flowType: 'implicit',
        storageKey: 'aridia-email-flow',
      },
    });
  }
  return implicitEmailClient.auth;
}

/** The session saved on this device, even if its access token has expired. */
export async function readStoredSession() {
  if (!isSupabaseConfigured) return null;
  try {
    const raw = await authStorage.getItem(AUTH_STORAGE_KEY);
    const session = raw ? JSON.parse(raw) : null;
    return session?.user?.id && session.refresh_token ? session : null;
  } catch {
    return null;
  }
}

export async function clearStoredSession() {
  if (!isSupabaseConfigured) return;
  try {
    if (native) await SecureStorage.clear({ prefix: KEYCHAIN_PREFIX });
    else {
      Object.keys(localStorage)
        .filter((key) => key.startsWith(AUTH_STORAGE_KEY))
        .forEach((key) => localStorage.removeItem(key));
    }
  } catch {
    // Nothing stored.
  }
}
