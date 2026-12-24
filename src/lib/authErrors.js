const AUTH_ERROR_MESSAGES = {
  email_address_not_authorized:
    'Verification email was not sent. This project is still on Supabase\'s built-in mailer, which only emails organization members. Add a custom SMTP provider in the Supabase dashboard.',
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
  weak_password: 'Password must be at least 6 characters.',
  same_password: 'Choose a password you have not used for this account.',
};

export const RECOVERY_SESSION_KEY = 'aridia-password-recovery';

export function emailRedirectTo() {
  if (typeof window === 'undefined') return '/auth/confirm';
  return `${window.location.origin}/auth/confirm`;
}

export function passwordResetRedirectTo() {
  if (typeof window === 'undefined') return '/reset-password';
  return `${window.location.origin}/reset-password`;
}

export function readAuthCallbackParams() {
  if (typeof window === 'undefined') {
    return {
      type: '',
      error: '',
      errorCode: '',
      errorDescription: '',
      tokenHash: '',
      code: '',
    };
  }
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const query = new URLSearchParams(window.location.search);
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
  if (AUTH_ERROR_MESSAGES[code]) return AUTH_ERROR_MESSAGES[code];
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
  const provider = user.app_metadata?.provider || user.identities?.[0]?.provider;
  return Boolean(provider && provider !== 'email');
}
