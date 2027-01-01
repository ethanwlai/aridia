import { Link } from 'react-router-dom';
import InfoPage, { ContactEmail, DeveloperName } from '../components/InfoPage';
import ExternalLink from '../components/ExternalLink';
import { MINIMUM_AGE } from '../lib/ageCheck';
import { SENTRY_DSN } from '../lib/platform';

export default function PrivacyPage() {
  return (
    <InfoPage title="Privacy Policy">
      <p className="auth-muted">Last updated December 31, 2026</p>
      <p>
        Aridia is a calendar and task planner operated by <DeveloperName /> (&quot;we&quot;). This policy explains what
        information Aridia handles and the choices you have.
      </p>

      <h2>Using Aridia as a guest</h2>
      <p>
        You can use Aridia without an account. As a guest, your tasks, events, settings, and search history are stored
        only on your device.
      </p>

      <h2>Information we collect</h2>
      <ul>
        <li><strong>Account details.</strong> Your email address and an account identifier. If you sign in with Google or Apple, we also receive the name and, for Google, the profile picture that provider shares.</li>
        <li><strong>Your calendar.</strong> When you are signed in, the tasks and events you create, including titles, notes, dates, times, and energy and priority levels, are stored with your account so they sync across devices. A copy is kept on your device for offline use.</li>
        <li><strong>Approximate location, if you turn on weather.</strong> Coordinates are rounded to about 1 km, or taken from the city you choose, and used only to look up a forecast. We don&apos;t link them to your account.</li>
        {SENTRY_DSN && (
          <li><strong>Crash reports, if you turn them on.</strong> Technical details about errors, such as the error message, app version, and device type. We remove email addresses, identifiers, and calendar content before sending.</li>
        )}
      </ul>

      <h2>How we use it</h2>
      <p>
        We use this information only to provide Aridia: to sign you in, sync your calendar, show the forecast, and keep
        the service secure. We don&apos;t sell your information, show ads, or track you across other apps and websites.
      </p>

      <h2>Service providers</h2>
      <ul>
        <li><ExternalLink href="https://supabase.com/privacy">Supabase</ExternalLink> hosts accounts and synced calendars.</li>
        <li><ExternalLink href="https://vercel.com/legal/privacy-policy">Vercel</ExternalLink> hosts the website and the weather service, and processes standard request data such as IP addresses.</li>
        <li><ExternalLink href="https://openweather.co.uk/privacy-policy">OpenWeather</ExternalLink> receives approximate coordinates or city searches when weather is on.</li>
        <li>Apple and Google handle sign-in when you choose those options.</li>
        {SENTRY_DSN && (
          <li><ExternalLink href="https://sentry.io/privacy/">Sentry</ExternalLink> processes crash reports when you opt in.</li>
        )}
      </ul>

      <h2>On your device</h2>
      <p>
        Settings, recent searches, and reminders stay on your device. Recent searches are cleared when you log out. In
        the iOS app, your sign-in session is kept in the iOS Keychain. In the Android app, it is kept in the Android
        Keystore. Where the law requires it, the apps ask the operating system whether your age range allows an account.
        That answer isn&apos;t stored or sent to us.
      </p>

      <h2 id="delete-account">Retention and deletion</h2>
      <p>
        We keep account data until you delete your account. To do that, open the menu, choose Account, then Delete
        account. You can also open the <Link to="/delete-account">Delete account</Link> page on the Aridia website
        without reinstalling the app. This permanently removes your account and synced calendar. Copies in our
        providers&apos; backups expire on their normal schedule. Guest data is removed when you delete the app or clear
        your browser data.
      </p>

      <h2>Your rights</h2>
      <p>
        You can edit or delete your calendar in the app at any time, and turn off weather in Settings. Depending on where
        you live, you may have the right to access, correct, export, or delete your information, or to object to its use.
        Contact us to make a request.
      </p>

      <h2>Children</h2>
      <p>
        Aridia accounts are for people {MINIMUM_AGE} and older. We don&apos;t knowingly collect information from children
        under {MINIMUM_AGE}. If you believe a child has created an account, contact us and we will delete it.
      </p>

      <h2>Changes</h2>
      <p>If this policy changes, we will update this page and the date above.</p>

      <h2>Contact</h2>
      <p>Questions or requests: <ContactEmail />. You can also visit <Link to="/support">Support</Link> or read the <Link to="/terms">Terms of Service</Link>.</p>
    </InfoPage>
  );
}
