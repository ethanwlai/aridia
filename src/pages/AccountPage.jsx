import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { MIN_PASSWORD_LENGTH, PASSWORD_TOO_SHORT, hasAppleIdentity } from '../lib/authErrors';
import { showConfirm } from '../lib/dialog';
import { haptic } from '../lib/haptics';
import { LegalLinks } from '../components/SocialSignIn';
import './AuthPages.css';

const PROVIDER_NAMES = { email: 'Email', google: 'Google', apple: 'Apple' };

export default function AccountPage() {
  const { user, signOut, updatePassword, deleteAccount } = useAuth();
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const provider = user?.app_metadata?.provider || user?.identities?.[0]?.provider || 'email';

  const handleSignOut = async () => {
    setError('');
    setSigningOut(true);
    try {
      await signOut();
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || 'Could not sign out.');
      setSigningOut(false);
    }
  };

  const handleDelete = async () => {
    setDeleteError('');
    haptic.warning();
    const appleNote = hasAppleIdentity(user) ? ' You may be asked to confirm with Apple.' : '';
    const confirmed = await showConfirm(
      `This permanently deletes your account and every task and event in it. It can't be undone.${appleNote}`,
      { title: 'Delete your account?', confirmLabel: 'Delete account', destructive: true },
    );
    if (!confirmed) return;
    setDeleting(true);
    try {
      await deleteAccount();
    } catch (err) {
      if (err?.code !== 'canceled') setDeleteError(err?.message || 'We couldn\'t delete your account. Please try again.');
      setDeleting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>Account</h1>
        <p className="auth-lead">Your tasks and events stay on this account and are hidden from other users.</p>
        <div className="auth-account-meta">
          <div>
            <span>Email</span>
            <strong>{user?.email || 'Signed in'}</strong>
          </div>
          <div>
            <span>Sign-in method</span>
            <strong>{PROVIDER_NAMES[provider] || provider}</strong>
          </div>
        </div>
        {provider === 'email' && (
          <form
            className="auth-form"
            onSubmit={async (event) => {
              event.preventDefault();
              setError('');
              setInfo('');
              if (password.length < MIN_PASSWORD_LENGTH) {
                setError(PASSWORD_TOO_SHORT);
                return;
              }
              if (password !== confirm) {
                setError('Passwords do not match.');
                return;
              }
              setSavingPassword(true);
              try {
                await updatePassword(password);
                setPassword('');
                setConfirm('');
                setInfo('Password updated.');
              } catch (err) {
                setError(err.message || 'Could not update the password.');
              } finally {
                setSavingPassword(false);
              }
            }}
          >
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
            <button className="auth-secondary" type="submit" disabled={savingPassword}>
              {savingPassword ? 'Saving…' : 'Change password'}
            </button>
          </form>
        )}
        {error && <p className="auth-error">{error}</p>}
        {info && <p className="auth-muted">{info}</p>}
        <div className="auth-account-actions">
          <button className="auth-secondary" type="button" onClick={handleSignOut} disabled={signingOut}>
            {signingOut ? 'Signing out…' : 'Log out'}
          </button>
          <Link className="auth-back" to="/">Back to calendar</Link>
        </div>
        <section className="settings-section account-danger">
          <h2>Delete account</h2>
          <p className="auth-muted">Permanently remove your account and all of its tasks and events.</p>
          {deleteError && <p className="auth-error" role="alert">{deleteError}</p>}
          <button className="auth-danger" type="button" onClick={handleDelete} disabled={deleting || signingOut}>
            {deleting ? 'Deleting…' : 'Delete account'}
          </button>
        </section>
        <LegalLinks />
      </div>
    </div>
  );
}
