import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { AUTH_UNAVAILABLE, isVerifiedUser } from '../lib/authErrors';
import SocialSignIn, { LegalLinks } from '../components/SocialSignIn';
import './AuthPages.css';

export default function LoginPage() {
  const { user, loading, configured, passwordRecovery, signIn, resendConfirmation } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [canResend, setCanResend] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

  if (loading) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <p className="auth-muted">Loading…</p>
        </div>
      </div>
    );
  }

  if (passwordRecovery) {
    return <Navigate to="/reset-password" replace />;
  }

  if (isVerifiedUser(user)) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setInfo('');
    setCanResend(false);
    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      setCanResend(err.code === 'email_not_confirmed');
      setError(err.message || 'Could not sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setError('');
    setInfo('');
    setResending(true);
    try {
      await resendConfirmation(email.trim());
      setInfo('Confirm your email to sign in.');
    } catch (err) {
      setError(err.message || 'Could not resend the verification email.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>Sign in</h1>
        <p className="auth-lead">Welcome back to Aridia.</p>
        {!configured && (
          <p className="auth-error">
            {AUTH_UNAVAILABLE}
          </p>
        )}
        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="auth-label">
            Email
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="auth-label">
            Password
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error && <p className="auth-error">{error}</p>}
          {info && <p className="auth-muted">{info}</p>}
          {canResend && (
            <button className="auth-secondary" type="button" onClick={handleResend} disabled={resending || submitting || !email.trim()}>
              {resending ? 'Sending…' : 'Resend verification email'}
            </button>
          )}
          <button className="auth-primary" type="submit" disabled={submitting || !configured}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <SocialSignIn disabled={submitting || !configured} setSubmitting={setSubmitting} setError={setError} />
        <p className="auth-switch">
          <Link to="/forgot-password">Forgot password?</Link>
        </p>
        <p className="auth-switch">
          Need an account? <Link to="/signup">Create one</Link>
        </p>
        <Link className="auth-back" to="/">Back</Link>
        <LegalLinks />
      </div>
    </div>
  );
}
