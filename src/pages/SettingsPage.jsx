import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isVerifiedUser } from '../lib/authErrors';
import { updateSettings, useSettings } from '../lib/settings';
import { cityLabel, getDeviceCoords, roundCoord, searchCities, setWeatherSource } from '../lib/weather';
import { REMINDER_LEAD_MINUTES, remindersSupported, requestReminderPermission } from '../lib/reminders';
import { crashReportingAvailable, setCrashReporting } from '../lib/crashReporting';
import { LegalLinks } from '../components/SocialSignIn';
import WeatherAttribution from '../components/WeatherAttribution';

function Toggle({ label, hint, checked, disabled, onChange }) {
  return (
    <label className="settings-toggle">
      <span>
        <strong>{label}</strong>
        <small>{hint}</small>
      </span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function WeatherSettings({ source, units }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const useDevice = async () => {
    setError('');
    setBusy('device');
    try {
      await getDeviceCoords();
      setWeatherSource({ mode: 'device' });
      setResults(null);
    } catch {
      setError('We couldn\'t get your location. Allow location access for Aridia, or search for a city below.');
    } finally {
      setBusy('');
    }
  };

  const search = async (event) => {
    event.preventDefault();
    if (query.trim().length < 2) {
      setError('Enter at least 2 characters.');
      return;
    }
    setError('');
    setResults(null);
    setBusy('search');
    try {
      setResults(await searchCities(query));
    } catch {
      setError('City search isn\'t available right now. Please try again.');
    } finally {
      setBusy('');
    }
  };

  const pick = (city) => {
    setWeatherSource({ mode: 'city', name: cityLabel(city), lat: roundCoord(city.lat), lon: roundCoord(city.lon) });
    setResults(null);
    setQuery('');
  };

  return (
    <section className="settings-section" id="weather">
      <h2>Weather</h2>
      <p className="auth-muted" role="status">
        {!source && 'Weather is off. Turn it on to see the forecast in your agenda.'}
        {source?.mode === 'device' && 'Showing weather for your approximate location.'}
        {source?.mode === 'city' && `Showing weather for ${source.name}.`}
      </p>
      <div className="settings-row">
        <button type="button" className="auth-secondary" onClick={useDevice} disabled={Boolean(busy) || source?.mode === 'device'}>
          {busy === 'device' ? 'Locating…' : 'Use my location'}
        </button>
        {source && (
          <button type="button" className="auth-secondary" onClick={() => setWeatherSource(null)}>Turn off</button>
        )}
      </div>
      <form className="settings-search" onSubmit={search}>
        <label className="auth-label">
          Or choose a city
          <input type="search" value={query} maxLength={80} placeholder="City name" onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button type="submit" className="auth-secondary" disabled={Boolean(busy)}>
          {busy === 'search' ? 'Searching…' : 'Search'}
        </button>
      </form>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {results && results.length === 0 && <p className="auth-muted">No cities found.</p>}
      {results && results.length > 0 && (
        <ul className="settings-results">
          {results.map((city) => (
            <li key={`${city.lat},${city.lon}`}>
              <button type="button" onClick={() => pick(city)}>{cityLabel(city)}</button>
            </li>
          ))}
        </ul>
      )}
      <div className="settings-segmented" role="group" aria-label="Temperature unit">
        {[['F', 'Fahrenheit (°F)'], ['C', 'Celsius (°C)']].map(([value, label]) => (
          <button key={value} type="button" aria-pressed={units === value} onClick={() => updateSettings({ units: value })}>
            {label}
          </button>
        ))}
      </div>
      <WeatherAttribution />
    </section>
  );
}

export default function SettingsPage() {
  const { user } = useAuth();
  const settings = useSettings();
  const { hash } = useLocation();
  const [reminderError, setReminderError] = useState('');
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  const toggleReminders = async (on) => {
    setReminderError('');
    if (!on) {
      updateSettings({ reminders: false });
      return;
    }
    setAsking(true);
    const granted = await requestReminderPermission();
    setAsking(false);
    if (granted) updateSettings({ reminders: true });
    else setReminderError('Notifications are off for Aridia. Turn them on in the Settings app to get reminders.');
  };

  return (
    <div className="auth-page">
      <main className="auth-card auth-card-wide">
        <div className="settings-header">
          <h1>Settings</h1>
          <Link className="auth-back" to="/">Done</Link>
        </div>
        <WeatherSettings source={settings.weather} units={settings.units} />
        {remindersSupported() && (
          <section className="settings-section">
            <h2>Reminders</h2>
            <Toggle
              label="Upcoming reminders"
              hint={`Get a notification ${REMINDER_LEAD_MINUTES} minutes before scheduled tasks and events.`}
              checked={settings.reminders}
              disabled={asking}
              onChange={toggleReminders}
            />
            {reminderError && <p className="auth-error" role="alert">{reminderError}</p>}
          </section>
        )}
        {crashReportingAvailable && (
          <section className="settings-section">
            <h2>Diagnostics</h2>
            <Toggle
              label="Share crash reports"
              hint="Send technical error details to help fix bugs. Your calendar and email are left out."
              checked={settings.crashReports}
              onChange={(on) => {
                updateSettings({ crashReports: on });
                setCrashReporting(on);
              }}
            />
          </section>
        )}
        <section className="settings-section">
          <h2>Account</h2>
          {isVerifiedUser(user) ? (
            <Link className="auth-secondary auth-primary-link" to="/account">Manage account</Link>
          ) : (
            <>
              <p className="auth-muted">You&apos;re using Aridia as a guest. Your calendar is saved only on this device.</p>
              <Link className="auth-primary auth-primary-link" to="/login">Sign in or create an account</Link>
            </>
          )}
        </section>
        <LegalLinks />
      </main>
    </div>
  );
}
