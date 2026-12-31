import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  handleDeleteAccount,
  resolvePublishableKey,
  resolveSecretKey,
} from './handler.js';

const ENV_NAMES = [
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_PUBLISHABLE_KEYS',
  'SUPABASE_PUBLISHABLE_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SECRET_KEYS',
  'SUPABASE_SECRET_KEY',
  'APPLE_TEAM_ID',
  'APPLE_KEY_ID',
  'APPLE_PRIVATE_KEY',
  'APPLE_CLIENT_ID',
  'APPLE_WEB_CLIENT_ID',
];

function readEnv() {
  const env: Record<string, string> = {};
  for (const name of ENV_NAMES) {
    env[name] = Deno.env.get(name) ?? '';
  }
  return env;
}

Deno.serve((req) => {
  const env = readEnv();
  const url = env.SUPABASE_URL;
  const userKey = resolvePublishableKey(env);
  const adminKey = resolveSecretKey(env);

  return handleDeleteAccount(req, {
    env,
    createUserClient: (jwt: string) =>
      createClient(url, userKey, {
        global: { headers: { Authorization: `Bearer ${jwt}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      }),
    createAdminClient: () =>
      createClient(url, adminKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      }),
    fetch: globalThis.fetch.bind(globalThis),
    crypto: globalThis.crypto,
    now: () => Date.now(),
    log: console,
  });
});
