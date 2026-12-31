import { beforeEach, describe, expect, it } from 'vitest';
import {
  authErrorMessage,
  clearPasswordRecovery,
  emailRedirectTo,
  hasPasswordRecoveryFlag,
  isRecoveryCallback,
  isVerifiedUser,
  markPasswordRecovery,
  passwordResetRedirectTo,
  readAuthCallbackParams,
  recoveryErrorMessage,
  toAuthError,
} from '../src/lib/authErrors';

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState({}, '', '/');
});

describe('auth redirects on the web', () => {
  it('uses the current origin', () => {
    expect(emailRedirectTo()).toBe(`${window.location.origin}/auth/confirm`);
    expect(passwordResetRedirectTo()).toBe(`${window.location.origin}/reset-password`);
  });
});

describe('callback parsing', () => {
  it('reads hash and query params', () => {
    window.history.replaceState({}, '', '/auth/confirm?token_hash=abc&type=recovery');
    const params = readAuthCallbackParams();
    expect(params.tokenHash).toBe('abc');
    expect(isRecoveryCallback(params)).toBe(true);
  });

  it('reads errors from the hash', () => {
    window.history.replaceState({}, '', '/#error=access_denied&error_code=otp_expired');
    expect(readAuthCallbackParams().errorCode).toBe('otp_expired');
  });
});

describe('isVerifiedUser', () => {
  it('requires confirmation for email users', () => {
    expect(isVerifiedUser(null)).toBe(false);
    expect(isVerifiedUser({ app_metadata: { provider: 'email' } })).toBe(false);
    expect(isVerifiedUser({ email_confirmed_at: '2026-01-01' })).toBe(true);
  });

  it('accepts OAuth users', () => {
    expect(isVerifiedUser({ app_metadata: { provider: 'google' } })).toBe(true);
    expect(isVerifiedUser({ identities: [{ provider: 'apple' }] })).toBe(true);
  });
});

describe('errors and recovery flag', () => {
  it('maps known codes and keeps unknown messages', () => {
    expect(authErrorMessage({ code: 'email_not_confirmed' })).toMatch(/Confirm your email/);
    expect(authErrorMessage({ message: 'boom' })).toBe('boom');
    expect(authErrorMessage(null)).toBe('Something went wrong.');
    expect(recoveryErrorMessage({ code: 'otp_expired' })).toMatch(/reset link has expired/);
    expect(toAuthError({ code: 'x', status: 400 }, 'fallback')).toMatchObject({ code: 'x', status: 400, message: 'fallback' });
  });

  it('tracks the recovery flag', () => {
    markPasswordRecovery();
    expect(hasPasswordRecoveryFlag()).toBe(true);
    clearPasswordRecovery();
    expect(hasPasswordRecoveryFlag()).toBe(false);
  });
});
