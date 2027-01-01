// Applies app.config.json and package.json to the Capacitor and Android projects,
// so the application ID, app name, and version each live in one place.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (file) => readFileSync(join(root, file), 'utf8');
const write = (file, text) => {
  const full = join(root, file);
  if (!existsSync(full) || readFileSync(full, 'utf8') !== text) writeFileSync(full, text);
};

const config = JSON.parse(read('app.config.json'));
const { version } = JSON.parse(read('package.json'));
const env = { ...loadEnv('production', root, ''), ...process.env };

if (!/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(config.appId)) {
  console.error(`Invalid appId in app.config.json: ${config.appId}`);
  process.exit(1);
}

function versionCode(value) {
  const [major = 0, minor = 0, patch = 0] = String(value).split('.').map((part) => Number.parseInt(part, 10) || 0);
  return major * 10000 + minor * 100 + patch;
}

const cap = JSON.parse(read('capacitor.config.json'));
cap.appId = config.appId;
cap.appName = config.appName;
cap.backgroundColor = config.backgroundColor;
cap.ios = { ...(cap.ios || {}), backgroundColor: config.backgroundColor };
cap.android = { ...(cap.android || {}), backgroundColor: config.backgroundColor, allowMixedContent: false };
cap.plugins.SplashScreen.backgroundColor = config.backgroundColor;
cap.plugins.LocalNotifications = {
  ...(cap.plugins.LocalNotifications || {}),
  iconColor: config.backgroundColor,
};
write('capacitor.config.json', `${JSON.stringify(cap, null, 2)}\n`);

const gradle = 'android/app/build.gradle';
write(gradle, read(gradle)
  .replace(/namespace = "[^"]+"/, `namespace = "${config.appId}"`)
  .replace(/applicationId "[^"]+"/, `applicationId "${config.appId}"`)
  .replace(/versionCode \d+/, `versionCode ${versionCode(version)}`)
  .replace(/versionName "[^"]+"/, `versionName "${version}"`));

const escapeXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
write('android/app/src/main/res/values/strings.xml', `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">${escapeXml(config.appName)}</string>
    <string name="title_activity_main">${escapeXml(config.appName)}</string>
    <string name="package_name">${escapeXml(config.appId)}</string>
    <string name="custom_url_scheme">${escapeXml(config.appId)}</string>
</resources>
`);

const domain = (env.VITE_UNIVERSAL_LINK_DOMAIN || '').trim();
if (domain && !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
  console.error(`Invalid VITE_UNIVERSAL_LINK_DOMAIN: ${domain}`);
  process.exit(1);
}

const appLinks = domain
  ? `
            <intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="https" android:host="${escapeXml(domain)}" android:pathPrefix="/auth/confirm" />
                <data android:scheme="https" android:host="${escapeXml(domain)}" android:pathPrefix="/reset-password" />
            </intent-filter>`
  : '';

write('android/app/src/main/AndroidManifest.xml', `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:supportsRtl="true"
        android:theme="@style/AppTheme"
        android:usesCleartextTraffic="false">

        <activity
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode|navigation|density"
            android:name=".MainActivity"
            android:label="@string/title_activity_main"
            android:theme="@style/AppTheme.NoActionBarLaunch"
            android:launchMode="singleTask"
            android:exported="true"
            android:windowSoftInputMode="adjustResize">

            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>

            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="${escapeXml(config.appId)}" android:host="auth" android:pathPrefix="/callback" />
            </intent-filter>${appLinks}

        </activity>

        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="\${applicationId}.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/file_paths"></meta-data>
        </provider>
    </application>

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" tools:node="remove" />
    <uses-permission android:name="android.permission.USE_LOCATION_BUTTON" tools:node="remove" />
</manifest>
`);

console.log(`Configured Android project: ${config.appId} ${version} (${versionCode(version)})`);
