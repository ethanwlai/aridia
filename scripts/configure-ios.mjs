// Applies app.config.json and package.json to the Capacitor and Xcode projects,
// so the bundle ID, app name, and version each live in one place.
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

if (!/^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(config.appId)) {
  console.error(`Invalid appId in app.config.json: ${config.appId}`);
  process.exit(1);
}

const cap = JSON.parse(read('capacitor.config.json'));
cap.appId = config.appId;
cap.appName = config.appName;
cap.backgroundColor = config.backgroundColor;
cap.ios.backgroundColor = config.backgroundColor;
cap.android = { ...(cap.android || {}), backgroundColor: config.backgroundColor };
cap.plugins.SplashScreen.backgroundColor = config.backgroundColor;
write('capacitor.config.json', `${JSON.stringify(cap, null, 2)}\n`);

const pbxproj = 'ios/App/App.xcodeproj/project.pbxproj';
write(pbxproj, read(pbxproj)
  .replace(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g, `PRODUCT_BUNDLE_IDENTIFIER = ${config.appId};`)
  .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`));

const escapeXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plist = 'ios/App/App/Info.plist';
write(plist, read(plist).replace(
  /(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*(<\/string>)/,
  `$1${escapeXml(config.appName)}$2`,
));

// Universal links stay off until a domain is provided.
const domain = (env.VITE_UNIVERSAL_LINK_DOMAIN || '').trim();
if (domain && !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
  console.error(`Invalid VITE_UNIVERSAL_LINK_DOMAIN: ${domain}`);
  process.exit(1);
}
const associated = domain
  ? `\t<key>com.apple.developer.associated-domains</key>\n\t<array>\n\t\t<string>applinks:${domain}</string>\n\t</array>\n`
  : '';
write('ios/App/App/App.entitlements', `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>com.apple.developer.applesignin</key>
	<array>
		<string>Default</string>
	</array>
	<key>com.apple.developer.declared-age-range</key>
	<true/>
${associated}</dict>
</plist>
`);

// Declare crash data only when crash reporting is built in.
const manifest = 'ios/App/App/PrivacyInfo.xcprivacy';
const crashEntry = `\t\t<dict>
\t\t\t<key>NSPrivacyCollectedDataType</key>
\t\t\t<string>NSPrivacyCollectedDataTypeCrashData</string>
\t\t\t<key>NSPrivacyCollectedDataTypeLinked</key>
\t\t\t<false/>
\t\t\t<key>NSPrivacyCollectedDataTypeTracking</key>
\t\t\t<false/>
\t\t\t<key>NSPrivacyCollectedDataTypePurposes</key>
\t\t\t<array>
\t\t\t\t<string>NSPrivacyCollectedDataTypePurposeAppFunctionality</string>
\t\t\t</array>
\t\t</dict>
`;
let privacy = read(manifest).replace(/\r\n/g, '\n').replace(crashEntry, '');
if ((env.VITE_SENTRY_DSN || '').trim()) {
  privacy = privacy.replace(/(<key>NSPrivacyCollectedDataTypes<\/key>\n\t<array>\n)/, `$1${crashEntry}`);
}
write(manifest, privacy);

console.log(`Configured iOS project: ${config.appId} ${version}`);
