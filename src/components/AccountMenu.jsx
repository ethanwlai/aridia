import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isVerifiedUser } from '../lib/authErrors';
import './AccountMenu.css';

export function accountAvatarUrl(user) {
  const meta = user?.user_metadata ?? {};
  if (meta.avatar_url) return meta.avatar_url;
  if (meta.picture) return meta.picture;
  const identities = Array.isArray(user?.identities) ? user.identities : [];
  const google = identities.find((identity) => identity.provider === 'google');
  const data = google?.identity_data ?? {};
  return data.avatar_url || data.picture || '';
}

export function accountDisplayName(user) {
  const meta = user?.user_metadata ?? {};
  const named = [meta.full_name, meta.name].find((value) => typeof value === 'string' && value.trim());
  if (named) return named.trim();
  return user?.email || 'Account';
}

export default function AccountMenu() {
  const { user, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (loading) return null;

  const signedIn = isVerifiedUser(user);
  const label = signedIn ? user.email || 'Account' : 'Guest';
  const initial = (user?.email || 'A').charAt(0).toUpperCase();
  const avatarUrl = signedIn ? accountAvatarUrl(user) : '';
  const close = () => setOpen(false);

  const handleSignOut = async () => {
    setSignOutError('');
    try {
      await signOut();
      setOpen(false);
      navigate('/');
    } catch (err) {
      setSignOutError(err?.message || 'Could not sign out.');
      setOpen(true);
    }
  };

  return (
    <div className="account-menu" ref={wrapRef}>
      <button
        type="button"
        className="account-avatar"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={signedIn ? `Account menu for ${label}` : 'Menu'}
        onClick={() => setOpen((prev) => !prev)}
        title={signedIn ? label : 'Menu'}
      >
        {!signedIn ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        ) : avatarUrl ? (
          <img src={avatarUrl} alt="" referrerPolicy="no-referrer" />
        ) : (
          <span>{initial}</span>
        )}
      </button>
      {open && (
        <div className="account-dropdown" role="menu">
          <div className="account-dropdown-email">{label}</div>
          {signedIn
            ? <Link role="menuitem" to="/account" onClick={close}>Account</Link>
            : <Link role="menuitem" to="/login" onClick={close}>Sign in</Link>}
          <Link role="menuitem" to="/settings" onClick={close}>Settings</Link>
          <Link role="menuitem" to="/support" onClick={close}>Support</Link>
          <Link role="menuitem" to="/privacy" onClick={close}>Privacy</Link>
          <Link role="menuitem" to="/terms" onClick={close}>Terms</Link>
          {signedIn && <button type="button" role="menuitem" onClick={handleSignOut}>Log out</button>}
          {signOutError && <p className="account-dropdown-error">{signOutError}</p>}
        </div>
      )}
    </div>
  );
}
