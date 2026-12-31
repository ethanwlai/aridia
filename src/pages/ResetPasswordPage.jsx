import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import {
  AUTH_UNAVAILABLE,
  MIN_PASSWORD_LENGTH,
  PASSWORD_TOO_SHORT,
  openedFromAppEmail,
  readAuthCallbackParams,
  recoveryErrorMessage,
  toAuthError,
} from '../lib/authErrors';
import './AuthPages.css';

function hasRecoveryCallback(params) {
  if (params.type === 'recovery' || params.code || params.tokenHash) return true;
  if (typeof window === 'undefined') return false;
  return /(?:^|[&#])(?:access_token|refresh_token|type=recovery)=/.test(
    `${window.location.search}${window.location.hash}`,
  );
}

export default function ResetPasswordPage() {
  const {
    user,
    loading,
    configured,
    passwordRecovery,
    updatePassword,
    beginPasswordRecovery,
    cancelPasswordRecovery,
    signOut,
  } = useAuth();
  const navigate = useNavigate();
  const [params] = useState(readAuthCallbackParams);
  const [fromApp] = useState(openedFromAppEmail);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [linkError, setLinkError] = useState(() => (
    params.error || params.errorCode || params.errorDescription
      ? recoveryErrorMessage(
        { code: params.errorCode, message: params.errorDescription || params.error },
        'This reset link is invalid. Request a new password reset.',
      )
      : ''
  ));
  const [formError, setFormError] = useState('');
  const [verifying, setVerifying] = useState(Boolean(params.tokenHash && params.type === 'recovery' && !params.errorCode));
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);

  const urlFailed = Boolean(params.error || params.errorCode || params.errorDescription);
  const pendingCallback = hasRecoveryCallback(params);

  useEffect(() => {
    if (!params.tokenHash || params.type !== 'recovery' || urlFailed) {
      setVerifying(false);
      return undefined;
    }
    if (!supabase) {
      setLinkError(AUTH_UNAVAILABLE);
      setVerifying(false);
      return undefined;
    }
    let cancelled = false;
    supabase.auth.verifyOtp({ token_hash: params.tokenHash, type: 'recovery' })
      .then(({ error: verifyError }) => {
        if (cancelled) return;
        if (verifyError) throw toAuthError(verifyError, 'This reset link is invalid. Request a new password reset.');
        beginPasswordRecovery();
        setVerifying(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLinkError(recoveryErrorMessage(err));
        setVerifying(false);
      });
    return () => {
      cancelled = true;
    };
  }, [params.tokenHash, params.type, urlFailed, beginPasswordRecovery]);

  useEffect(() => {
    if (loading || verifying) return undefined;
    if (passwordRecovery && user) {
      setSessionReady(true);
      return undefined;
    }
    const delay = pendingCallback ? 2000 : 250;
    const timer = window.setTimeout(() => setSessionReady(true), delay);
    return () => window.clearTimeout(timer);
  }, [loading, verifying, passwordRecovery, user, pendingCallback]);

  useEffect(() => {
    if (!saved || fromApp) return undefined;
    const timer = window.setTimeout(() => {
      navigate('/login', { replace: true });
    }, 1600);
    return () => window.clearTimeout(timer);
  }, [saved, navigate, fromApp]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (password.length < MIN_PASSWORD_LENGTH) {
      setFormError(PASSWORD_TOO_SHORT);
      return;
    }
    if (password !== confirm) {
      setFormError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await updatePassword(password);
      setSaved(true);
      try {
        await signOut();
      } catch {
        // Confirmation still shows; the recovery session is no longer needed.
      }
    } catch (err) {
      setFormError(err.message || 'Could not update the password.');
    } finally {
      setSubmitting(false);
    }
  };

  const waiting = !saved && (loading || verifying || (!sessionReady && !urlFailed && !linkError));
  const canReset = Boolean(passwordRecovery && user && !urlFailed && !linkError);

  useEffect(() => {
    if (waiting || saved || canReset) return;
    cancelPasswordRecovery();
  }, [waiting, saved, canReset, cancelPasswordRecovery]);

  if (waiting) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <p className="auth-muted">Checking your reset link…</p>
        </div>
      </div>
    );
  }

  if (saved) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h1>Password updated</h1>
          {fromApp ? (
            <>
              <p className="auth-lead">Your password was changed. Return to the Aridia app and sign in with your new password.</p>
              <p className="auth-switch"><Link to="/login">Sign in on the web instead</Link></p>
            </>
          ) : (
            <>
              <p className="auth-lead">Your password was changed. Sign in with your new password.</p>
              <Link className="auth-primary auth-primary-link" to="/login">Sign in</Link>
            </>
          )}
        </div>
      </div>
    );
  }

  if (!canReset) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h1>Reset link expired</h1>
          <p className="auth-lead">
            {linkError || 'This reset link is invalid or has expired. Request a new password reset.'}
          </p>
          {!configured && (
            <p className="auth-error">
              {AUTH_UNAVAILABLE}
            </p>
          )}
          {fromApp && <p className="auth-lead">Return to the Aridia app to request a new link.</p>}
          <Link className="auth-primary auth-primary-link" to="/forgot-password">Request a new link</Link>
          <p className="auth-switch">
            <Link to="/login">Sign in</Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>Choose a new password</h1>
        <p className="auth-lead">Enter a new password for your Aridia account.</p>
        {!configured && (
          <p className="auth-error">
            {AUTH_UNAVAILABLE}
          </p>
        )}
        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="auth-label">
            New password
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={MIN_PASSWORD_LENGTH}
            />
          </label>
          <label className="auth-label">
            Confirm password
            <input
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              minLength={MIN_PASSWORD_LENGTH}
            />
          </label>
          {formError && <p className="auth-error">{formError}</p>}
          <button className="auth-primary" type="submit" disabled={submitting || !configured}>
            {submitting ? 'Saving…' : 'Save password'}
          </button>
        </form>
        <Link className="auth-back" to="/login">Back to sign in</Link>
      </div>
    </div>
  );
}
