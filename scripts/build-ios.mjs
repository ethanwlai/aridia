// Builds the web bundle for iOS and syncs it into the Xcode project.
// Usage: node scripts/build-ios.mjs [--screenshots]
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const screenshots = process.argv.includes('--screenshots');
const env = { ...loadEnv('production', root, ''), ...process.env };

const required = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'];
if (env.ARIDIA_RELEASE === '1') required.push('VITE_SUPPORT_EMAIL', 'VITE_DEVELOPER_NAME');
const missing = screenshots ? [] : required.filter((key) => !env[key]);
if (missing.length) {
  console.error(`iOS build stopped. Missing required settings: ${missing.join(', ')}`);
  process.exit(1);
}
if (!screenshots && env.VITE_SCREENSHOT_MODE) {
  console.error('iOS build stopped. VITE_SCREENSHOT_MODE is only allowed with --screenshots.');
  process.exit(1);
}

function run(args, extraEnv = {}) {
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run(['scripts/configure-ios.mjs']);
run(['node_modules/vite/bin/vite.js', 'build', '--mode', 'production'], {
  VITE_NATIVE_BUILD: '1',
  VITE_SCREENSHOT_MODE: screenshots ? '1' : '',
});
const preload = process.platform === 'win32' ? ['--require', join(root, 'scripts/win-symlinks.cjs')] : [];
run([...preload, 'node_modules/@capacitor/cli/bin/capacitor', 'sync', 'ios']);
