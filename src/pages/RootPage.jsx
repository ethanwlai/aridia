import { useCallback, useEffect, useState } from 'react';
import App from '../App';
import { useAuth } from '../context/AuthContext';
import { isRecoveryCallback, isVerifiedUser, readAuthCallbackParams } from '../lib/authErrors';
import { isGuestSession, setGuestSession, SHOW_LANDING_EVENT } from '../lib/guest';
import { isAppShell } from '../lib/platform';
import LandingPage from './LandingPage';
import WelcomePage from './WelcomePage';

function recoveryResetHref() {
  if (typeof window === 'undefined') return '';
  const params = readAuthCallbackParams();
  if (!isRecoveryCallback(params) && params.type !== 'recovery') return '';
  return `/reset-password${window.location.search}${window.location.hash}`;
}

export default function RootPage() {
  const { user, loading, passwordRecovery } = useAuth();
  const [guest, setGuest] = useState(isGuestSession);
  const [forceLanding, setForceLanding] = useState(false);
  const recoveryHref = recoveryResetHref();

  useEffect(() => {
    if (recoveryHref) {
      window.location.replace(recoveryHref);
      return;
    }
    if (passwordRecovery) window.location.replace('/reset-password');
  }, [recoveryHref, passwordRecovery]);

  useEffect(() => {
    const onShowLanding = () => {
      setGuest(false);
      setForceLanding(true);
    };
    window.addEventListener(SHOW_LANDING_EVENT, onShowLanding);
    return () => window.removeEventListener(SHOW_LANDING_EVENT, onShowLanding);
  }, []);

  const continueAsGuest = useCallback(() => {
    setGuestSession();
    setGuest(true);
    setForceLanding(false);
  }, []);

  const openCalendar = useCallback(() => {
    setForceLanding(false);
  }, []);

  if (loading || recoveryHref || passwordRecovery) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <p className="auth-muted">Loading…</p>
        </div>
      </div>
    );
  }

  if (!forceLanding && (isVerifiedUser(user) || guest)) {
    return <App />;
  }

  if (isAppShell()) {
    return (
      <WelcomePage
        onContinueAsGuest={continueAsGuest}
        onOpenCalendar={isVerifiedUser(user) ? openCalendar : undefined}
        returning={isGuestSession()}
      />
    );
  }

  return (
    <LandingPage
      onContinueAsGuest={continueAsGuest}
      onOpenCalendar={isVerifiedUser(user) ? openCalendar : undefined}
    />
  );
}
