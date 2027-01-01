import { describe, expect, it } from 'vitest';
import { missingProductionEnv } from '../scripts/production-env.mjs';

describe('production web env guard', () => {
  it('lists missing public launch settings', () => {
    expect(missingProductionEnv({})).toEqual([
      'VITE_SUPABASE_URL',
      'VITE_SUPABASE_ANON_KEY',
      'VITE_SUPPORT_EMAIL',
      'VITE_DEVELOPER_NAME',
    ]);
  });

  it('accepts a complete production env', () => {
    expect(missingProductionEnv({
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'anon',
      VITE_SUPPORT_EMAIL: 'support@example.com',
      VITE_DEVELOPER_NAME: 'Example',
    })).toEqual([]);
  });

  it('skips screenshot builds', () => {
    expect(missingProductionEnv({ VITE_SCREENSHOT_MODE: '1' })).toEqual([]);
  });
});
