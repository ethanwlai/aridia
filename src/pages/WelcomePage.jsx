import { Link } from 'react-router-dom';
import aridiaSphere from '../assets/aridia-sphere.png';
import aridiaWordmarkWhite from '../assets/aridia-wordmark-white.png';
import { LegalLinks } from '../components/SocialSignIn';

export default function WelcomePage({ onContinueAsGuest, onOpenCalendar, returning }) {
  return (
    <main className="welcome-page">
      <div className="welcome-hero">
        <img className="welcome-sphere" src={aridiaSphere} alt="" width={96} height={96} />
        <img className="welcome-wordmark" src={aridiaWordmarkWhite} alt="Aridia" width={152} height={61} />
        <h1>Keep your day in motion.</h1>
        <p>Tasks that change with how you feel, so you can get more done.</p>
      </div>
      <div className="welcome-actions">
        {onOpenCalendar ? (
          <button type="button" className="auth-primary" onClick={onOpenCalendar}>Open calendar</button>
        ) : (
          <>
            <Link className="auth-primary auth-primary-link" to="/signup">Create account</Link>
            <Link className="auth-secondary auth-primary-link" to="/login">Sign in</Link>
            <button type="button" className="welcome-guest" onClick={onContinueAsGuest}>
              {returning ? 'Back to my calendar' : 'Continue as guest'}
            </button>
            <p className="welcome-note">Guest calendars are saved only on this device.</p>
          </>
        )}
        <LegalLinks />
      </div>
    </main>
  );
}
