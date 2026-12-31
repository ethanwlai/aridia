// Crash reporting stays off unless a Sentry DSN is configured and the user opts in.
import { SENTRY_DSN, SCREENSHOT_MODE, isNative } from './platform';
import { getSettings } from './settings';

export const crashReportingAvailable = Boolean(SENTRY_DSN) && !SCREENSHOT_MODE;

const EMAIL = /[^\s@"'<>()]+@[^\s@"'<>()]+\.[a-z]{2,}/gi;
const JWT = /eyJ[\w-]+\.[\w-]+\.[\w-]+/g;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const URL_TAIL = /((?:https?|capacitor):\/\/[^\s?#"'<>]*)[?#][^\s"'<>]*/gi;
const SECRET_PARAM = /\b(access_token|refresh_token|token_hash|token|code|lat|lon|q|apikey|password)=[^&\s"']+/gi;
const BEARER = /Bearer\s+[\w.-]+/gi;

export function scrubText(text) {
  if (typeof text !== 'string') return text;
  return text
    .replace(URL_TAIL, '$1')
    .replace(JWT, '[token]')
    .replace(BEARER, 'Bearer [token]')
    .replace(SECRET_PARAM, '$1=[redacted]')
    .replace(EMAIL, '[email]')
    .replace(UUID, '[id]');
}

function stripUrl(url) {
  return typeof url === 'string' ? scrubText(url.split(/[?#]/)[0]) : url;
}

export function scrubBreadcrumb(crumb) {
  // Console output and UI breadcrumbs can contain task titles and search text.
  if (!crumb || crumb.category === 'console' || crumb.category?.startsWith('ui.')) return null;
  const data = crumb.data ? { ...crumb.data } : undefined;
  if (data) {
    for (const key of ['url', 'from', 'to']) if (data[key]) data[key] = stripUrl(data[key]);
  }
  return { ...crumb, message: scrubText(crumb.message), data };
}

export function scrubEvent(event) {
  const clean = { ...event };
  delete clean.user;
  delete clean.extra;
  delete clean.server_name;
  if (clean.request) clean.request = { url: stripUrl(clean.request.url) };
  if (clean.message) clean.message = scrubText(clean.message);
  if (clean.transaction) clean.transaction = stripUrl(clean.transaction);
  if (clean.exception?.values) {
    clean.exception = {
      ...clean.exception,
      values: clean.exception.values.map((value) => ({ ...value, value: scrubText(value.value) })),
    };
  }
  if (clean.breadcrumbs) clean.breadcrumbs = clean.breadcrumbs.map(scrubBreadcrumb).filter(Boolean);
  return clean;
}

let client = null;
let enabled = false;

export async function setCrashReporting(on) {
  if (!crashReportingAvailable) return;
  enabled = Boolean(on);
  if (!enabled || client) return;
  client = import('@sentry/react').then((Sentry) => {
    Sentry.init({
      dsn: SENTRY_DSN,
      release: `aridia@${import.meta.env.VITE_APP_VERSION || '1.0.0'}`,
      environment: isNative() ? 'ios' : 'web',
      sendDefaultPii: false,
      tracesSampleRate: 0,
      integrations: (defaults) => defaults.filter((i) => i.name !== 'BrowserSession'),
      beforeSend: (event) => (enabled ? scrubEvent(event) : null),
      beforeBreadcrumb: scrubBreadcrumb,
    });
    return Sentry;
  }).catch(() => {
    client = null;
    return null;
  });
  await client;
}

export function initCrashReporting() {
  return setCrashReporting(getSettings().crashReports);
}

export function reportError(error) {
  if (!enabled || !client) return;
  client.then((Sentry) => Sentry?.captureException(error));
}
