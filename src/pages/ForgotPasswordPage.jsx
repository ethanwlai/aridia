import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isVerifiedUser } from '../lib/authErrors';
import './AuthPages.css';

export default function ForgotPasswordPage() {
  const { user, loading, configured, passwordRecovery, requestPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [submitting, setSubmitting] = useState(false);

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
    setSubmitting(true);
    try {
      await requestPasswordReset(email.trim());
      setInfo('If that email has an account, a reset link is on the way.');
    } catch (err) {
      setError(err.message || 'Could not send a reset email.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>Reset password</h1>
        <p className="auth-lead">Enter your account email and we will send a reset link.</p>
        {!configured && (
          <p className="auth-error">
            Authentication is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local.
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
          {error && <p className="auth-error">{error}</p>}
          {info && <p className="auth-muted">{info}</p>}
          <button className="auth-primary" type="submit" disabled={submitting || !configured}>
            {submitting ? 'Sending…' : 'Send reset link'}
          </button>
        </form>
        <p className="auth-switch">
          Remembered it? <Link to="/login">Sign in</Link>
        </p>
        <Link className="auth-back" to="/">Back</Link>
      </div>
    </div>
  );
}
