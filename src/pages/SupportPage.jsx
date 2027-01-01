import { Link } from 'react-router-dom';
import InfoPage, { ContactEmail } from '../components/InfoPage';
import { SUPPORT_EMAIL } from '../lib/platform';

const FAQ = [
  ['Do I need an account?', 'No. Choose Continue as guest to keep your calendar on this device. Create an account later and your guest calendar moves into it.'],
  ['How does the motivation slider work?', 'Set how motivated you feel and Aridia reorders your tasks to match. Each task has an energy level you choose when you create it.'],
  ['How do I schedule a task automatically?', 'Open the actions menu on a task and choose Auto-Schedule. Aridia finds the next open time before the deadline.'],
  ['Can I use Aridia offline?', 'Yes. Your calendar stays available offline, and changes you make sync when you reconnect.'],
  ['I didn\'t get a confirmation or reset email.', 'Check your spam folder, wait a few minutes, then request another email. If you signed up with Apple or Google, use that same button to sign in.'],
  ['How do I turn on weather?', 'Open Settings and choose Use my location or search for a city. You can also switch between Fahrenheit and Celsius there.'],
  ['How do reminders work?', 'In the Aridia app, turn on Upcoming reminders in Settings. You\'ll get a notification 10 minutes before scheduled tasks and events.'],
  ['How do I delete my account?', 'Open the menu, choose Account, then Delete account. You can also visit the Delete account page on the Aridia website. This permanently removes your account and calendar. If you can\'t sign in, email us from the address on the account.'],
];

export default function SupportPage() {
  return (
    <InfoPage title="Support">
      <p>Need help with Aridia or found a bug? Email <ContactEmail /> and include your device and what happened.</p>
      {SUPPORT_EMAIL && (
        <a className="auth-primary auth-primary-link" href={`mailto:${SUPPORT_EMAIL}?subject=Aridia%20support`}>Email support</a>
      )}
      <h2>Common questions</h2>
      {FAQ.map(([question, answer]) => (
        <details key={question} className="support-faq">
          <summary>{question}</summary>
          <p>{answer}</p>
        </details>
      ))}
      <p><Link to="/privacy">Privacy Policy</Link> · <Link to="/terms">Terms of Service</Link> · <Link to="/delete-account">Delete account</Link></p>
    </InfoPage>
  );
}
