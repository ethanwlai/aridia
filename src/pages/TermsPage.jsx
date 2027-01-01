import { Link } from 'react-router-dom';
import InfoPage, { ContactEmail, DeveloperName } from '../components/InfoPage';
import { MINIMUM_AGE } from '../lib/ageCheck';

export default function TermsPage() {
  return (
    <InfoPage title="Terms of Service">
      <p className="auth-muted">Last updated January 1, 2027</p>
      <p>
        These terms are an agreement between you and <DeveloperName /> (&quot;we&quot;) for using Aridia, a calendar and
        task planner. By using Aridia, you agree to these terms and to our <Link to="/privacy">Privacy Policy</Link>.
      </p>

      <h2>The service</h2>
      <p>
        Aridia lets you plan tasks and events, match work to your energy, and optionally show weather. You can use it as
        a guest on one device, or create an account to sync a calendar. Aridia is free. There are no ads and no in-app
        purchases.
      </p>

      <h2>Accounts</h2>
      <p>
        Accounts are for people {MINIMUM_AGE} and older. You are responsible for the email address and sign-in method on
        your account, and for keeping your password private. You can delete your account at any time from Account, or
        from the <Link to="/delete-account">Delete account</Link> page.
      </p>

      <h2>Your content</h2>
      <p>
        You keep ownership of the tasks, events, and notes you create. You give us permission to store and sync that
        content only so we can provide Aridia. Do not upload content that is illegal, harmful, or that you do not have
        the right to use.
      </p>

      <h2>Acceptable use</h2>
      <p>
        Do not misuse Aridia. That includes trying to access another person&apos;s account or calendar, disrupting the
        service, or using it to break the law. We may suspend or delete an account that does those things.
      </p>

      <h2>Weather and optional features</h2>
      <p>
        Weather, reminders, and crash reports stay off until you turn them on. Forecasts come from OpenWeather and can
        be incomplete or late. Reminders are a convenience and are not a guarantee that you will be notified.
      </p>

      <h2>Availability</h2>
      <p>
        We aim to keep Aridia available, but the service may be interrupted for maintenance, outages, or factors outside
        our control. Guest calendars stay on your device. Signed-in calendars sync when you are online.
      </p>

      <h2>Disclaimer</h2>
      <p>
        Aridia is provided as-is. We do not promise that it will be error-free or that it will meet every planning need.
        To the extent the law allows, we are not liable for lost data, missed reminders, or decisions you make based on
        the app.
      </p>

      <h2>Changes</h2>
      <p>
        If these terms change, we will update this page and the date above. Continued use after a change means you
        accept the updated terms.
      </p>

      <h2>Contact</h2>
      <p>
        Questions: <ContactEmail />. You can also visit <Link to="/support">Support</Link>.
      </p>
    </InfoPage>
  );
}
