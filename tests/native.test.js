import { beforeEach, describe, expect, it, vi } from 'vitest';
import { completeDeepLink, createNonce, parseDeepLink } from '../src/lib/nativeAuth';
import { canCreateAccount, resetAgeCheck } from '../src/lib/ageCheck';
import { planReminders, MAX_REMINDERS } from '../src/lib/reminders';
import { scrubBreadcrumb, scrubEvent, scrubText } from '../src/lib/crashReporting';
import { attachBackend, clearAllLocalData, clearSearchHistory, detachBackend, flushStorage, storage } from '../src/lib/storage';
import { forecastByDate, formatTemp, roundCoord } from '../src/lib/weather';
import { classifySwipe } from '../src/hooks/useSwipe';
import { appSiteAssociation } from '../api/_lib/appSiteAssociation.mjs';
import { assetLinks } from '../api/_lib/assetLinks.mjs';
import { handleAndroidBack, registerBackHandler } from '../src/lib/androidBack';

const opts = { appId: 'com.aridia.app', domain: 'app.example.com' };

beforeEach(() => {
  localStorage.clear();
  resetAgeCheck();
});

describe('deep links', () => {
  it('accepts only known links', () => {
    expect(parseDeepLink('com.aridia.app://auth/callback?code=abc', opts)).toMatchObject({ kind: 'oauth', code: 'abc' });
    expect(parseDeepLink('com.aridia.app://evil?code=abc', opts)).toBe(null);
    expect(parseDeepLink('https://evil.com/auth/confirm?code=abc', opts)).toBe(null);
    expect(parseDeepLink('https://app.example.com/auth/confirm?source=app&code=abc', opts)).toMatchObject({ kind: 'email', path: '/auth/confirm' });
  });

  it('exchanges OAuth codes and refuses implicit tokens on the custom scheme', async () => {
    const client = { auth: { exchangeCodeForSession: vi.fn(async () => ({ error: null })) } };
    await completeDeepLink(parseDeepLink('com.aridia.app://auth/callback?code=abc', opts), client, { flowId: 'f' });
    expect(client.auth.exchangeCodeForSession).toHaveBeenCalledWith('abc', { flowId: 'f' });
    await expect(completeDeepLink(parseDeepLink('com.aridia.app://auth/callback#access_token=a&refresh_token=b', opts), client)).rejects.toThrow();
  });

  it('routes recovery links', async () => {
    const client = { auth: { exchangeCodeForSession: async () => ({ error: null }) } };
    const onRecovery = vi.fn();
    const link = parseDeepLink('https://app.example.com/reset-password?source=app&code=abc', opts);
    expect(await completeDeepLink(link, client, { onRecovery })).toBe('/reset-password');
    expect(onRecovery).toHaveBeenCalled();
    const hashed = parseDeepLink('https://app.example.com/auth/confirm?source=app&token_hash=t&type=signup', opts);
    expect(await completeDeepLink(hashed, client)).toBe('/auth/confirm?token_hash=t&type=signup');
  });

  it('hashes the nonce', async () => {
    const { raw, hashed } = await createNonce();
    expect(hashed).toMatch(/^[0-9a-f]{64}$/);
    expect(hashed).not.toBe(raw);
  });

  it('serves the association only with a team id', () => {
    expect(appSiteAssociation({})).toBe(null);
    expect(appSiteAssociation({ APPLE_TEAM_ID: 'ABCDE12345' }).applinks.details[0].appIDs[0]).toMatch(/^ABCDE12345\./);
  });

  it('serves asset links only with a signing fingerprint', () => {
    expect(assetLinks({})).toBe(null);
    const fingerprint = 'AA:'.repeat(31) + 'AA';
    expect(assetLinks({ ANDROID_SHA256_CERT_FINGERPRINTS: fingerprint })[0].target.package_name).toBe('com.aridia.app');
  });
});

describe('android back button', () => {
  it('lets a registered handler keep the app open', () => {
    const stop = registerBackHandler(() => true);
    expect(handleAndroidBack()).toBe(true);
    stop();
  });
});

describe('age check', () => {
  const plugin = (required, result) => ({
    getRegulatoryRequirements: async () => ({ ageAssuranceRequired: required }),
    requestAgeRange: vi.fn(async () => result),
  });
  it('skips where not required', async () => {
    const p = plugin(false);
    expect(await canCreateAccount(p)).toBe(true);
    expect(p.requestAgeRange).not.toHaveBeenCalled();
  });
  it('blocks under 13 and allows older', async () => {
    expect(await canCreateAccount(plugin(true, { status: 'SHARED', ageRange: { lowerBound: null, upperBound: 12 } }))).toBe(false);
    resetAgeCheck();
    expect(await canCreateAccount(plugin(true, { status: 'SHARED', ageRange: { lowerBound: 13, upperBound: 15 } }))).toBe(true);
  });
});

describe('reminders', () => {
  it('plans 10 minutes ahead for upcoming timed items', () => {
    const now = new Date(2026, 11, 30, 9, 0);
    const base = { id: 'a', title: 'A', deadline: '2026-12-30', startTime: '10:00' };
    const plan = planReminders([base, { ...base, status: 'completed' }, { ...base, startTime: '' }, { ...base, startTime: '09:05' }], now);
    expect(plan).toHaveLength(1);
    expect(plan[0].schedule.at).toEqual(new Date(2026, 11, 30, 9, 50));
    expect(planReminders(Array(100).fill(base), now)).toHaveLength(MAX_REMINDERS);
  });
});

describe('crash report scrubbing', () => {
  it('removes personal data', () => {
    expect(scrubText('fail for a@b.com at https://x.co/p?code=1')).toBe('fail for [email] at https://x.co/p');
    const event = scrubEvent({ user: { email: 'a@b.com' }, request: { url: 'https://x.co/a#access_token=z', headers: {} }, extra: { t: 1 } });
    expect(event.user).toBeUndefined();
    expect(event.extra).toBeUndefined();
    expect(event.request).toEqual({ url: 'https://x.co/a' });
    expect(scrubBreadcrumb({ category: 'ui.click' })).toBe(null);
    expect(scrubBreadcrumb({ category: 'fetch', data: { url: '/api/weather?lat=1' } }).data.url).toBe('/api/weather');
  });
});

describe('storage', () => {
  it('migrates, persists, and clears', async () => {
    localStorage.setItem('aridia-tasks', '[]');
    let saved = null;
    await attachBackend({ read: async () => null, write: async (d) => { saved = d; } });
    expect(storage.getItem('aridia-tasks')).toBe('[]');
    expect(localStorage.getItem('aridia-tasks')).toBe(null);
    storage.setItem('aridia-recent-searches', 'x');
    await flushStorage();
    expect(JSON.parse(saved)['aridia-recent-searches']).toBe('x');
    clearSearchHistory();
    expect(storage.keys()).toEqual(['aridia-tasks']);
    await clearAllLocalData();
    expect(saved).toBe('{}');
    detachBackend();
  });
});

describe('weather and gestures', () => {
  it('converts and rounds', () => {
    expect(roundCoord(40.7128)).toBe(40.71);
    expect(formatTemp(68, 'C')).toBe('20°');
    expect(formatTemp(68.4, 'F')).toBe('68°');
    expect(Object.keys(forecastByDate({ daily: [{ high: 1, low: 0 }, { high: 2, low: 1 }] }, new Date(2026, 11, 31)))).toEqual(['2026-12-31', '2027-01-01']);
  });
  it('classifies swipes', () => {
    expect(classifySwipe(-100, 10, 200)).toBe('left');
    expect(classifySwipe(100, 10, 200)).toBe('right');
    expect(classifySwipe(100, 90, 200)).toBe(null);
    expect(classifySwipe(100, 0, 900)).toBe(null);
  });
});
