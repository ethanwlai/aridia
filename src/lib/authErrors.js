import { emailLinkUrl, isNative } from './platform';
import { isTransientError } from './network';

export const MIN_PASSWORD_LENGTH = 8;
export const PASSWORD_TOO_SHORT = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
export const EMAIL_NOT_SENT = 'We couldn\'t send the email right now. Please try again later.';
export const AUTH_UNAVAILABLE = import.meta.env.DEV
  ? 'Authentication is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local.'
  : 'Sign-in is unavailable right now. Please try again later.';
export const OFFLINE_MESSAGE = 'You appear to be offline. Check your connection and try again.';

const AUTH_ERROR_MESSAGES = {
  email_address_not_authorized: EMAIL_NOT_SENT,
  unexpected_failure: 'Something went wrong on our side. Please try again later.',
  over_email_send_rate_limit:
    'Too many emails were sent. Wait a few minutes, then try again.',
  email_not_confirmed: 'Confirm your email to sign in.',
  otp_expired: 'This confirmation link has expired. Resend the verification email and try again.',
  email_exists: 'An account with this email already exists. Sign in instead.',
  user_already_exists: 'An account with this email already exists. Sign in instead.',
  over_request_rate_limit: 'Too many attempts. Wait a few minutes and try again.',
  flow_state_expired: 'This reset link has expired. Request a new password reset.',
  flow_state_not_found: 'This reset link is invalid. Request a new password reset.',
  otp_disabled: 'This reset link is invalid. Request a new password reset.',
  weak_password: PASSWORD_TOO_SHORT,
  same_password: 'Choose a password you have not used for this account.',
  invalid_credentials: 'Incorrect email or password.',
  bad_code_verifier: 'Sign-in could not be completed. Please try again.',
  pkce_code_verifier_not_found: 'Sign-in could not be completed. Please try again.',
};

export const RECOVERY_SESSION_KEY = 'aridia-password-recovery';

export function emailRedirectTo() {
  if (typeof window === 'undefined') return '/auth/confirm';
  return emailLinkUrl('/auth/confirm');
}

export function passwordResetRedirectTo() {
  if (typeof window === 'undefined') return '/reset-password';
  return emailLinkUrl('/reset-password');
}

/** True when an email link requested from a native app was opened in a web browser. */
export function openedFromAppEmail() {
  if (typeof window === 'undefined' || isNative()) return false;
  return new URLSearchParams(window.location.search).get('source') === 'app';
}

export function readAuthCallbackParams(location = typeof window === 'undefined' ? null : window.location) {
  if (!location) {
    return {
      type: '',
      error: '',
      errorCode: '',
      errorDescription: '',
      tokenHash: '',
      code: '',
    };
  }
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
  const query = new URLSearchParams(location.search);
  return {
    type: hash.get('type') || query.get('type') || '',
    error: hash.get('error') || query.get('error') || '',
    errorCode: hash.get('error_code') || query.get('error_code') || '',
    errorDescription: hash.get('error_description') || query.get('error_description') || '',
    tokenHash: query.get('token_hash') || '',
    code: query.get('code') || '',
  };
}

export function isRecoveryCallback(params = readAuthCallbackParams()) {
  return params.type === 'recovery' || (params.tokenHash && params.type === 'recovery');
}

export function recoveryErrorMessage(error, fallback = 'This reset link is invalid. Request a new password reset.') {
  const code = error?.code || error?.errorCode || '';
  if (code === 'otp_expired' || code === 'flow_state_expired') {
    return 'This reset link has expired. Request a new password reset.';
  }
  return authErrorMessage(error, fallback);
}

export function markPasswordRecovery() {
  try {
    sessionStorage.setItem(RECOVERY_SESSION_KEY, '1');
  } catch {
    // ignore quota / private mode
  }
}

export function clearPasswordRecovery() {
  try {
    sessionStorage.removeItem(RECOVERY_SESSION_KEY);
  } catch {
    // ignore
  }
}

export function hasPasswordRecoveryFlag() {
  try {
    return sessionStorage.getItem(RECOVERY_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function authErrorMessage(error, fallback = 'Something went wrong.') {
  const code = error?.code || '';
  if (code === 'weak_password' && error?.reasons?.some?.((r) => r !== 'length')) {
    return 'Choose a stronger password.';
  }
  if (AUTH_ERROR_MESSAGES[code]) return AUTH_ERROR_MESSAGES[code];
  if (error && !code && isTransientError(error)) return OFFLINE_MESSAGE;
  if (/error sending .*email/i.test(error?.message || '')) return EMAIL_NOT_SENT;
  return error?.message || fallback;
}

export function toAuthError(error, fallback) {
  const wrapped = new Error(authErrorMessage(error, fallback));
  wrapped.code = error?.code || '';
  wrapped.status = error?.status;
  return wrapped;
}

export function isVerifiedUser(user) {
  if (!user) return false;
  if (user.email_confirmed_at) return true;
  const provider = user.app_metadata?.provider || user?.identities?.[0]?.provider;
  return Boolean(provider && provider !== 'email');
}

export function hasAppleIdentity(user) {
  if (!user) return false;
  return user.app_metadata?.provider === 'apple'
    || Boolean(user.app_metadata?.providers?.includes?.('apple'))
    || Boolean(user.identities?.some?.((identity) => identity.provider === 'apple'));
}
