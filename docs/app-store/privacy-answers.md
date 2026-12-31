# App Privacy answers

These answers match `ios/App/App/PrivacyInfo.xcprivacy` and the current app behavior. Enter them in App Store Connect under App Privacy.

Aridia does not track users. It does not show ads, does not use the advertising identifier, and does not share data with data brokers.

Privacy Policy URL: https://aridia.vercel.app/privacy

## Do you or your third-party partners collect data from this app?

Yes.

## Data types to declare

For every type below:

- Used for tracking: No
- Purpose: App Functionality

| App Store type | Linked to the user | Why |
| --- | --- | --- |
| Contact Info → Email Address | Yes | Account sign-in. Guests do not send an email. |
| Contact Info → Name | Yes | Apple or Google may share a name at sign-in. Email accounts may not include a name. |
| Identifiers → User ID | Yes | Supabase account id, used to store and sync the calendar. |
| User Content → Other User Content | Yes | Task and event titles, notes, dates, times, energy, and priority, stored with the account. |
| Location → Coarse Location | No | Optional weather. Coordinates are rounded to about 1 km, or taken from a city the user picks. Weather stays off until the user turns it on in Settings. |

Guest calendars stay on the device and are not collected.

Search history, reminder schedules, and settings stay on the device.

The Declared Age Range check stays in memory and is not sent to Aridia.

## Data types not declared

Leave these off unless the product changes:

- Precise Location. The app asks for location, then rounds it before the weather request.
- Contacts, photos, microphone, health, purchases, advertising, browsing history.
- Diagnostics, unless you turn on Sentry (see below).
- Crash data from Apple. You do not collect Apple crash reports yourself.

If Google sign-in stores a profile photo URL with the account, add **User Content → Photos or Videos**, linked to the user, App Functionality, not used for tracking. Confirm this against the live Supabase user record before you submit.

Vercel and Supabase may keep IP addresses in server logs. If those logs are kept longer than needed to serve the request, Apple treats that as collection. In that case declare the data type that matches how you use the IP address, often **Identifiers → Device ID** or a location type, and say it is not used for tracking.

## If Sentry is enabled

Crash reporting stays off unless `VITE_SENTRY_DSN` is set **and** the user turns on **Share crash reports** in Settings.

If you ship a build with a DSN:

1. `npm run ios:build` adds this Crash Data entry to `PrivacyInfo.xcprivacy` automatically:

```xml
<dict>
	<key>NSPrivacyCollectedDataType</key>
	<string>NSPrivacyCollectedDataTypeCrashData</string>
	<key>NSPrivacyCollectedDataTypeLinked</key>
	<false/>
	<key>NSPrivacyCollectedDataTypeTracking</key>
	<false/>
	<key>NSPrivacyCollectedDataTypePurposes</key>
	<array>
		<string>NSPrivacyCollectedDataTypePurposeAppFunctionality</string>
	</array>
</dict>
```

2. In App Store Connect, add **Diagnostics → Crash Data**. Linked to the user: No. Used for tracking: No. Purpose: App Functionality.

3. Update the privacy policy. The in-app policy already mentions crash reports when a DSN is present.

Sentry is initialized with `sendDefaultPii: false`. The app strips emails, tokens, ids, and URL query strings, and drops console and UI breadcrumbs that could contain task titles. Do not turn on Sentry session replay or performance tracing without updating this label.

## Privacy manifest notes

The manifest also lists required-reason APIs:

- User Defaults, reason `CA92.1` (app-only defaults)
- File timestamp, reason `C617.1` (files inside the app container)

`NSPrivacyTracking` is false. Tracking domains are empty.
