export const PRODUCTION_WEB_ENV = [
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY',
  'VITE_SUPPORT_EMAIL',
  'VITE_DEVELOPER_NAME',
];

export function missingProductionEnv(env = {}) {
  if (env.VITE_SCREENSHOT_MODE === '1') return [];
  return PRODUCTION_WEB_ENV.filter((key) => !String(env[key] || '').trim());
}
