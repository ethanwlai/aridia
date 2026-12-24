import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { clearGuestSession } from '../lib/guest';
import {
  clearPasswordRecovery,
  emailRedirectTo,
  hasPasswordRecoveryFlag,
  markPasswordRecovery,
  passwordResetRedirectTo,
  toAuthError,
} from '../lib/authErrors';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [passwordRecovery, setPasswordRecovery] = useState(() => hasPasswordRecoveryFlag());

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return undefined;
    }

    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      setUser(data.session?.user ?? null);
      setLoading(false);
    }).catch(() => {
      if (!mounted) return;
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') {
        markPasswordRecovery();
        setPasswordRecovery(true);
      }
      if (event === 'SIGNED_OUT') {
        clearPasswordRecovery();
        setPasswordRecovery(false);
      }
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      setLoading(false);
    });

    return () => {
      mounted = false;
      listener?.subscription?.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email, password) => {
    if (!supabase) throw new Error('Authentication is not configured.');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      throw toAuthError(error, 'Could not sign in.');
    }
  }, []);

  const signUp = useCallback(async (email, password) => {
    if (!supabase) throw new Error('Authentication is not configured.');
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: emailRedirectTo() },
    });
    if (error) {
      throw toAuthError(error, 'Could not create an account.');
    }
    if (data?.session) {
      await supabase.auth.signOut({ scope: 'global' });
      clearGuestSession();
      const configError = new Error(
        'Email confirmation is turned off for this project. Turn Confirm email on in the Supabase dashboard, then create the account again.',
      );
      configError.code = 'confirmation_required';
      throw configError;
    }
    return data;
  }, []);

  const resendConfirmation = useCallback(async (email) => {
    if (!supabase) throw new Error('Authentication is not configured.');
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: emailRedirectTo() },
    });
    if (error) throw toAuthError(error, 'Could not resend the verification email.');
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) throw new Error('Authentication is not configured.');
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/` },
    });
    if (error) {
      throw error;
    }
  }, []);

  const requestPasswordReset = useCallback(async (email) => {
    if (!supabase) throw new Error('Authentication is not configured.');
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: passwordResetRedirectTo(),
    });
    if (error) throw toAuthError(error, 'Could not send a reset email.');
  }, []);

  const updatePassword = useCallback(async (password) => {
    if (!supabase) throw new Error('Authentication is not configured.');
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw toAuthError(error, 'Could not update the password.');
  }, []);

  const beginPasswordRecovery = useCallback(() => {
    markPasswordRecovery();
    setPasswordRecovery(true);
  }, []);

  const cancelPasswordRecovery = useCallback(() => {
    clearPasswordRecovery();
    setPasswordRecovery(false);
  }, []);

  const signOut = useCallback(async () => {
    clearPasswordRecovery();
    setPasswordRecovery(false);
    if (!supabase) {
      clearGuestSession();
      return;
    }
    const { error } = await supabase.auth.signOut({ scope: 'global' });
    if (error) throw error;
    clearGuestSession();
  }, []);

  const value = useMemo(() => ({
    user,
    session,
    loading,
    passwordRecovery,
    configured: isSupabaseConfigured,
    signIn,
    signUp,
    resendConfirmation,
    signInWithGoogle,
    requestPasswordReset,
    updatePassword,
    beginPasswordRecovery,
    cancelPasswordRecovery,
    signOut,
  }), [user, session, loading, passwordRecovery, signIn, signUp, resendConfirmation, signInWithGoogle, requestPasswordReset, updatePassword, beginPasswordRecovery, cancelPasswordRecovery, signOut]);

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
