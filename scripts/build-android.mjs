// Builds the web bundle for Android and syncs it into the Gradle project.
// Usage: node scripts/build-android.mjs [--screenshots] [--bundle]
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const screenshots = process.argv.includes('--screenshots');
const bundle = process.argv.includes('--bundle');
const env = { ...loadEnv('production', root, ''), ...process.env };

const required = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'];
if (env.ARIDIA_RELEASE === '1') required.push('VITE_SUPPORT_EMAIL', 'VITE_DEVELOPER_NAME');
const missing = screenshots ? [] : required.filter((key) => !env[key]);
if (missing.length) {
  console.error(`Android build stopped. Missing required settings: ${missing.join(', ')}`);
  process.exit(1);
}
if (!screenshots && env.VITE_SCREENSHOT_MODE) {
  console.error('Android build stopped. VITE_SCREENSHOT_MODE is only allowed with --screenshots.');
  process.exit(1);
}

function run(command, args, extraEnv = {}, cwd = root) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run(process.execPath, ['scripts/configure-android.mjs']);
run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--mode', 'production'], {
  VITE_NATIVE_BUILD: '1',
  VITE_SCREENSHOT_MODE: screenshots ? '1' : '',
});
const preload = process.platform === 'win32' ? ['--require', join(root, 'scripts/win-symlinks.cjs')] : [];
run(process.execPath, [...preload, 'node_modules/@capacitor/cli/bin/capacitor', 'sync', 'android']);

if (!bundle) process.exit(0);

const sdk = env.ANDROID_HOME || env.ANDROID_SDK_ROOT || join(env.LOCALAPPDATA || '', 'Android', 'Sdk');
if (!existsSync(sdk) && !env.ANDROID_HOME && !env.ANDROID_SDK_ROOT) {
  console.error('Android bundle stopped. Install the Android SDK and set ANDROID_HOME.');
  process.exit(1);
}

const wrapper = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
const signed = Boolean(env.ANDROID_KEYSTORE_PATH && env.ANDROID_KEYSTORE_PASSWORD && env.ANDROID_KEY_ALIAS && env.ANDROID_KEY_PASSWORD);
run(wrapper, [signed ? 'bundleRelease' : 'bundleDebug'], {
  ANDROID_HOME: env.ANDROID_HOME || sdk,
}, join(root, 'android'));
