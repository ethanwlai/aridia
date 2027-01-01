import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase, isSupabaseConfigured, emailAuthClient, readStoredSession, clearStoredSession } from '../lib/supabase';
import { clearGuestSession } from '../lib/guest';
import {
  AUTH_UNAVAILABLE,
  MIN_PASSWORD_LENGTH,
  OFFLINE_MESSAGE,
  PASSWORD_TOO_SHORT,
  authErrorMessage,
  clearPasswordRecovery,
  emailRedirectTo,
  hasAppleIdentity,
  hasPasswordRecoveryFlag,
  markPasswordRecovery,
  passwordResetRedirectTo,
  toAuthError,
} from '../lib/authErrors';
import { APPLE_WEB_SIGNIN, SCREENSHOT_MODE, appleSignInAvailable, isNative, nativePlatform, oauthCallbackUrl } from '../lib/platform';
import { isOffline, isTransientError, onReconnect, withTimeout } from '../lib/network';
import { clearAllLocalData, clearSearchHistory, flushStorage, readJson, storage, writeJson } from '../lib/storage';
import { AGE_BLOCKED_MESSAGE, canCreateAccount } from '../lib/ageCheck';
import { appleFullName, canceledError, completeDeepLink, parseDeepLink, requestAppleCredential } from '../lib/nativeAuth';
import { clearUserCache, flushQueue } from '../lib/sync';
import { clearReminders } from '../lib/reminders';
import { resetSettings } from '../lib/settings';
import { setCrashReporting } from '../lib/crashReporting';
import { showAlert } from '../lib/dialog';

const AuthContext = createContext(null);
const OAUTH_FLOW_KEY = 'aridia-oauth-flow';
const PENDING_DELETE_KEY = 'aridia-pending-delete';

function requireClient() {
  if (!supabase) throw new Error(AUTH_UNAVAILABLE);
}

function requireOnline() {
  if (isOffline()) throw new Error(OFFLINE_MESSAGE);
}

function requirePassword(password) {
  if ((password || '').length < MIN_PASSWORD_LENGTH) {
    throw Object.assign(new Error(PASSWORD_TOO_SHORT), { code: 'weak_password' });
  }
}

// Social sign-in can create an account from either page, so it is checked too.
async function requireAge() {
  if (!(await canCreateAccount())) {
    throw Object.assign(new Error(AGE_BLOCKED_MESSAGE), { code: 'age_restricted' });
  }
}

function navigateInApp(route) {
  window.history.replaceState({}, '', route);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

async function invokeDeleteAccount(body) {
  const { data, error } = await supabase.functions.invoke('delete-account', { body });
  if (error || !data?.deleted) {
    if (error && isTransientError(error)) throw new Error(OFFLINE_MESSAGE);
    throw new Error('We couldn\'t delete your account right now. Please try again later.');
  }
  return data;
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [signedOut, setSignedOut] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(() => hasPasswordRecoveryFlag());
  const sessionRef = useRef(null);
  const oauthRef = useRef(null);
  const user = session?.user ?? null;

  const applySession = useCallback((next) => {
    sessionRef.current = next ?? null;
    setSession(next ?? null);
    if (next) setSignedOut(false);
    setLoading(false);
  }, []);

  const beginPasswordRecovery = useCallback(() => {
    markPasswordRecovery();
    setPasswordRecovery(true);
  }, []);

  const cancelPasswordRecovery = useCallback(() => {
    clearPasswordRecovery();
    setPasswordRecovery(false);
  }, []);

  useEffect(() => {
    if (!supabase || SCREENSHOT_MODE) {
      setLoading(false);
      return undefined;
    }

    let mounted = true;
    let settled = false;

    const restore = async () => {
      const stored = await readStoredSession();
      // Open straight into the saved calendar when the token can't be refreshed.
      if (stored && isOffline() && mounted && !settled) applySession(stored);
      try {
        const request = supabase.auth.getSession();
        const { data, error } = stored ? await withTimeout(request, 4000) : await request;
        if (!mounted) return;
        if (data?.session) applySession(data.session);
        else if (stored && error && isTransientError(error)) applySession(stored);
        else if (!settled) applySession(null);
        settled = true;
      } catch (err) {
        if (!mounted || settled) return;
        applySession(stored && isTransientError(err) ? stored : null);
      }
    };
    restore();

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      // restore() decides what an empty initial session means.
      if (event === 'INITIAL_SESSION' && !nextSession) return;
      settled = true;
      if (event === 'PASSWORD_RECOVERY') beginPasswordRecovery();
      if (event === 'SIGNED_OUT') cancelPasswordRecovery();
      applySession(nextSession);
    });

    const stopReconnect = onReconnect(() => {
      if (sessionRef.current) supabase.auth.getSession().catch(() => {});
    });

    return () => {
      mounted = false;
      stopReconnect();
      listener?.subscription?.unsubscribe();
    };
  }, [applySession, beginPasswordRecovery, cancelPasswordRecovery]);

  const finishOAuth = useCallback((error) => {
    const pending = oauthRef.current;
    oauthRef.current = null;
    if (!pending) return false;
    pending.cleanup();
    if (error) pending.reject(error);
    else pending.resolve();
    return true;
  }, []);

  // OAuth callbacks and app links that open the native app.
  useEffect(() => {
    if (!supabase || !isNative() || SCREENSHOT_MODE) return undefined;
    let handle = null;
    let stopped = false;
    const handled = new Set();

    const onUrl = async (url) => {
      if (!url || handled.has(url)) return;
      const link = parseDeepLink(url);
      if (!link) return;
      handled.add(url);
      if (link.kind === 'oauth') {
        const flow = readJson(OAUTH_FLOW_KEY);
        if (!flow) return;
        storage.removeItem(OAUTH_FLOW_KEY);
        if (oauthRef.current) oauthRef.current.completing = true;
        import('@capacitor/browser').then(({ Browser }) => Browser.close()).catch(() => {});
        try {
          const route = await completeDeepLink(link, supabase, { flowId: flow.flowId });
          if (!finishOAuth(null)) navigateInApp(route);
        } catch (err) {
          const wrapped = toAuthError(err, 'Sign-in could not be completed. Please try again.');
          if (!finishOAuth(wrapped)) showAlert(wrapped.message, { title: 'Sign-in failed' });
        }
        return;
      }
      try {
        const route = await completeDeepLink(link, supabase, { onRecovery: beginPasswordRecovery });
        const { data } = await supabase.auth.getSession();
        if (data?.session) applySession(data.session);
        navigateInApp(route);
      } catch (err) {
        showAlert(authErrorMessage(err, 'This link could not be opened.'), { title: 'Link problem' });
      }
    };

    import('@capacitor/app').then(async ({ App }) => {
      const h = await App.addListener('appUrlOpen', ({ url }) => onUrl(url));
      if (stopped) h.remove();
      else handle = h;
      const launch = await App.getLaunchUrl();
      if (!stopped && launch?.url && sessionStorage.getItem('aridia-launch-url') !== launch.url) {
        sessionStorage.setItem('aridia-launch-url', launch.url);
        onUrl(launch.url);
      }
    }).catch((err) => console.error('Deep link setup failed', err));

    return () => {
      stopped = true;
      handle?.remove();
    };
  }, [applySession, beginPasswordRecovery, finishOAuth]);

  const signIn = useCallback(async (email, password) => {
    requireClient();
    requireOnline();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      throw toAuthError(error, 'Could not sign in.');
    }
  }, []);

  const signUp = useCallback(async (email, password) => {
    requireClient();
    requirePassword(password);
    requireOnline();
    await requireAge();
    const client = emailAuthClient();
    const { data, error } = await client.signUp({
      email,
      password,
      options: { emailRedirectTo: emailRedirectTo() },
    });
    if (error) {
      throw toAuthError(error, 'Could not create an account.');
    }
    if (data?.session) {
      await client.signOut({ scope: 'global' });
      clearGuestSession();
      const configError = new Error(import.meta.env.DEV
        ? 'Email confirmation is turned off for this project. Turn Confirm email on in the Supabase dashboard, then create the account again.'
        : 'We couldn\'t finish creating your account. Please try again later.');
      configError.code = 'confirmation_required';
      throw configError;
    }
    return data;
  }, []);

  const resendConfirmation = useCallback(async (email, { fromApp = false } = {}) => {
    requireClient();
    requireOnline();
    const redirect = emailRedirectTo();
    const { error } = await emailAuthClient().resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: fromApp && !isNative() ? `${redirect}?source=app` : redirect },
    });
    if (error) throw toAuthError(error, 'Could not resend the verification email.');
  }, []);

  const signInWithGoogle = useCallback(async () => {
    requireClient();
    requireOnline();
    await requireAge();
    if (!isNative()) {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: oauthCallbackUrl() },
      });
      if (error) throw toAuthError(error, 'Google sign-in failed.');
      return;
    }

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: oauthCallbackUrl(), skipBrowserRedirect: true },
    });
    if (error || !data?.url) throw toAuthError(error, 'Google sign-in failed.');
    writeJson(OAUTH_FLOW_KEY, { flowId: data.flowId || null });

    const { Browser } = await import('@capacitor/browser');
    finishOAuth(canceledError());
    let timer = null;
    const handle = await Browser.addListener('browserFinished', () => {
      // Give a callback that arrives alongside the dismissal a moment to land.
      timer = setTimeout(() => {
        if (oauthRef.current && !oauthRef.current.completing) finishOAuth(canceledError());
      }, 800);
    });
    const done = new Promise((resolve, reject) => {
      oauthRef.current = {
        resolve,
        reject,
        completing: false,
        cleanup: () => {
          clearTimeout(timer);
          handle.remove();
        },
      };
    });
    try {
      await Browser.open({ url: data.url, presentationStyle: 'popover' });
    } catch (err) {
      finishOAuth(toAuthError(err, 'Google sign-in failed.'));
    }
    await done;
  }, [finishOAuth]);

  const signInWithApple = useCallback(async () => {
    requireClient();
    requireOnline();
    await requireAge();
    if (!isNative()) {
      if (!APPLE_WEB_SIGNIN) throw new Error('Sign in with Apple is only available in the Aridia apps.');
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'apple',
        options: { redirectTo: oauthCallbackUrl() },
      });
      if (error) throw toAuthError(error, 'Apple sign-in failed.');
      return;
    }
    let credential;
    try {
      credential = await requestAppleCredential();
    } catch (err) {
      if (err?.code === 'canceled') throw err;
      throw new Error('Apple sign-in failed. Please try again.');
    }
    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: credential.idToken,
      nonce: credential.rawNonce,
    });
    if (error) throw toAuthError(error, 'Apple sign-in failed.');
    // Apple shares the name only on the first authorization.
    const fullName = appleFullName(credential);
    if (fullName) {
      await supabase.auth.updateUser({ data: { full_name: fullName } }).catch(() => {});
    }
  }, []);

  const requestPasswordReset = useCallback(async (email) => {
    requireClient();
    requireOnline();
    const { error } = await emailAuthClient().resetPasswordForEmail(email, {
      redirectTo: passwordResetRedirectTo(),
    });
    if (error) throw toAuthError(error, 'Could not send a reset email.');
  }, []);

  const updatePassword = useCallback(async (password) => {
    requireClient();
    requirePassword(password);
    requireOnline();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw toAuthError(error, 'Could not update the password.');
  }, []);

  const endLocalSession = useCallback(async () => {
    setSignedOut(true);
    await clearStoredSession();
    // With nothing stored, a local sign-out only resets the client's own state.
    await withTimeout(supabase.auth.signOut({ scope: 'local' }), 2000).catch(() => {});
    await clearStoredSession();
    cancelPasswordRecovery();
    clearGuestSession();
    applySession(null);
  }, [applySession, cancelPasswordRecovery]);

  const signOut = useCallback(async () => {
    cancelPasswordRecovery();
    clearSearchHistory();
    setSignedOut(true);
    const userId = sessionRef.current?.user?.id;
    if (!supabase) {
      clearGuestSession();
      return;
    }
    if (!isOffline()) {
      try {
        if (userId) await withTimeout(flushQueue(userId), 4000).catch(() => {});
        await withTimeout(supabase.auth.signOut({ scope: 'global' }), 5000);
      } catch {
        // Signing out on this device must still work.
      }
    }
    // Unsynced edits stay queued for this account and sync at the next sign-in.
    if (userId) clearUserCache(userId);
    await clearReminders();
    await endLocalSession();
    await flushStorage();
  }, [cancelPasswordRecovery, endLocalSession]);

  const finishDeletion = useCallback(async (body, isApple) => {
    const result = await invokeDeleteAccount(body);
    await clearReminders();
    setCrashReporting(false);
    await endLocalSession();
    await clearAllLocalData();
    try {
      Object.keys(sessionStorage).filter((key) => key.startsWith('aridia-') && key !== 'aridia-preview-native')
        .forEach((key) => sessionStorage.removeItem(key));
    } catch {
      // Nothing stored.
    }
    resetSettings();
    showAlert(
      isApple && !result.appleRevoked
        ? 'Your account and calendar were deleted. To finish disconnecting Apple, open your Apple Account settings and stop using Sign in with Apple for Aridia.'
        : 'Your account and calendar were permanently deleted.',
      { title: 'Account deleted' },
    );
  }, [endLocalSession]);

  const deleteAccount = useCallback(async () => {
    requireClient();
    requireOnline();
    const current = sessionRef.current;
    const isApple = hasAppleIdentity(current?.user);
    const body = {};
    if (isApple && isNative() && appleSignInAvailable()) {
      // A fresh authorization code lets the server revoke the Apple token.
      const credential = await requestAppleCredential();
      body.appleAuthorizationCode = credential.authorizationCode;
      body.appleClient = nativePlatform() === 'ios' ? 'ios' : 'web';
    } else if (isApple && current?.provider_refresh_token) {
      body.appleRefreshToken = current.provider_refresh_token;
      body.appleClient = 'web';
    } else if (isApple && APPLE_WEB_SIGNIN) {
      sessionStorage.setItem(PENDING_DELETE_KEY, JSON.stringify({ userId: current.user.id, at: Date.now() }));
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'apple',
        options: { redirectTo: `${window.location.origin}/account` },
      });
      if (error) {
        sessionStorage.removeItem(PENDING_DELETE_KEY);
        throw toAuthError(error, 'Apple sign-in failed.');
      }
      return;
    }
    await finishDeletion(body, isApple);
  }, [finishDeletion]);

  // Resumes a web deletion after Apple re-authentication.
  useEffect(() => {
    if (!session || isNative()) return;
    let pending = null;
    try {
      pending = JSON.parse(sessionStorage.getItem(PENDING_DELETE_KEY) || 'null');
      sessionStorage.removeItem(PENDING_DELETE_KEY);
    } catch {
      return;
    }
    if (!pending || pending.userId !== session.user?.id || Date.now() - pending.at > 10 * 60000) return;
    if (!session.provider_refresh_token && !session.provider_token) return;
    const body = session.provider_refresh_token
      ? { appleRefreshToken: session.provider_refresh_token, appleClient: 'web' }
      : {};
    finishDeletion(body, true).catch((err) => showAlert(err.message, { title: 'Account not deleted' }));
  }, [session, finishDeletion]);

  const value = useMemo(() => ({
    user,
    session,
    loading,
    signedOut,
    passwordRecovery,
    configured: isSupabaseConfigured,
    signIn,
    signUp,
    resendConfirmation,
    signInWithGoogle,
    signInWithApple,
    requestPasswordReset,
    updatePassword,
    beginPasswordRecovery,
    cancelPasswordRecovery,
    signOut,
    deleteAccount,
  }), [user, session, loading, signedOut, passwordRecovery, signIn, signUp, resendConfirmation, signInWithGoogle, signInWithApple, requestPasswordReset, updatePassword, beginPasswordRecovery, cancelPasswordRecovery, signOut, deleteAccount]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

// Fast Refresh warning is expected: this file exports the provider and its hook.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
