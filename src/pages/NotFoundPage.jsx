import { Link } from 'react-router-dom';
import InfoPage from '../components/InfoPage';

export default function NotFoundPage() {
  return (
    <InfoPage title="Page not found">
      <p>That page is not part of Aridia. Check the address, or go back to the calendar.</p>
      <p>
        <Link className="auth-primary auth-primary-link" to="/">Back to Aridia</Link>
      </p>
    </InfoPage>
  );
}
