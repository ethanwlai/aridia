import { Link } from 'react-router-dom';
import InfoPage, { ContactEmail } from '../components/InfoPage';
import { useAuth } from '../context/AuthContext';
import { isVerifiedUser } from '../lib/authErrors';
import AccountPage from './AccountPage';

export default function DeleteAccountPage() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <InfoPage title="Delete account">
        <p className="auth-muted">Loading…</p>
      </InfoPage>
    );
  }

  if (isVerifiedUser(user)) return <AccountPage />;

  return (
    <InfoPage title="Delete account">
      <p>
        This page lets you delete an Aridia account and the calendar stored with it. You do not need to reinstall the
        app.
      </p>
      <p>
        Sign in with the same email, Google, or Apple account, then choose Delete account. Deletion is permanent.
      </p>
      <p>
        <Link className="auth-primary auth-primary-link" to="/login">Sign in to delete your account</Link>
      </p>
      <p>
        If you cannot sign in, email <ContactEmail /> from the address on the account and ask us to delete it.
      </p>
      <p>
        <Link to="/privacy">Privacy Policy</Link> · <Link to="/terms">Terms of Service</Link> · <Link to="/support">Support</Link>
      </p>
    </InfoPage>
  );
}
