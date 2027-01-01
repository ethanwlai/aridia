# Setup guide

This is the list of steps you have to do yourself. The app code, iOS project, Android project, and GitHub workflows cannot finish these for you.

Placeholders such as `[YOUR NAME]` and `[YOUR SUPPORT EMAIL]` are for you to fill in. Do not invent a name or email.

Work through the sections in order the first time. Later releases usually need only a new build, screenshots if the UI changed, and store metadata.

## 1. Apple Developer enrollment

1. Enroll at [developer.apple.com/programs](https://developer.apple.com/programs/). A paid Apple Developer Program membership is required to ship on the App Store and TestFlight.
2. After enrollment, open [App Store Connect](https://appstoreconnect.apple.com) and accept any pending agreements. Paid Apps is not required; Aridia has no in-app purchases.
3. Note your Team ID from [Membership details](https://developer.apple.com/account). You will use it as `APPLE_TEAM_ID`.
4. Create the app in App Store Connect:
   - Platforms: iOS
   - Name: use the store name from [listing.md](app-store/listing.md), not the plain name Aridia
   - Primary language: English
   - Bundle ID: must match `appId` in `app.config.json`
   - SKU: any unique string, for example `aridia-ios`
   - User Access: Full Access

You need a Mac with Xcode 27 to archive locally. GitHub's `xcode-27` runner can archive and upload without a Mac of your own, after the secrets below are set.

## 2. Bundle ID and iOS project

The default bundle ID is `com.aridia.app`. If that ID is not available on your team, or you want your own reverse-DNS name:

1. Register the App ID in [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list).
2. Change `appId` in `app.config.json`.
3. Run `npm run ios:configure`.

`ios:configure` writes the bundle ID, display name, and version into the Capacitor and Xcode projects. It also writes `ios/App/App/App.entitlements`.

If you change the bundle ID, update every place that uses it: Sign in with Apple, Google OAuth if you add an iOS client, Supabase redirect URLs, and universal links.

## 3. Capabilities

On the App ID, enable:

- Sign in with Apple
- Declared Age Range

Enable Associated Domains only after you have a universal link domain. `npm run ios:configure` adds `applinks:[YOUR DOMAIN]` to the entitlements when `VITE_UNIVERSAL_LINK_DOMAIN` is set. Leave that variable empty until the domain is ready.

In Xcode, the App target should show the same capabilities. Automatic signing will create a matching profile if the App ID has them.

Push notifications are not used. Reminders are local notifications and do not need a push capability.

## 4. Supabase

Create a project at [supabase.com](https://supabase.com). Copy the project URL and the anon (publishable) key. Never put the service role key in the app, in Vercel frontend env, or in git.

### Schema

In the SQL editor, run `supabase/schema.sql`. Re-run it if the `items` table already exists; the script is written to be safe to apply again.

### Auth settings

Authentication → Providers → Email:

- Confirm email: **on**
- Minimum password length: **8** (the app also requires 8)

Authentication → URL Configuration:

- Site URL: `https://aridia.vercel.app` in production. Use `http://localhost:5173` only while you are working locally.
- Redirect URLs must include:

```
http://localhost:5173/auth/confirm
http://localhost:5173/reset-password
http://localhost:5173/**
com.aridia.app://auth/callback
https://aridia.vercel.app/auth/confirm**
https://aridia.vercel.app/reset-password**
https://aridia.vercel.app/**
```

If you set a universal link domain, also add:

```
https://[YOUR UNIVERSAL LINK DOMAIN]/auth/confirm**
https://[YOUR UNIVERSAL LINK DOMAIN]/reset-password**
https://[YOUR UNIVERSAL LINK DOMAIN]/**
```

Email links from the iOS app include `?source=app`. The wildcards are required so those URLs still match. If `/reset-password` is missing, Auth falls back to the Site URL and the reset screen never opens.

Replace `com.aridia.app` if you changed `appId`.

### Custom SMTP

The built-in Supabase mailer only delivers to organization members, at a low hourly limit. Before real users sign up:

1. Authentication → Emails → SMTP Settings: enable a custom provider.
2. Verify the sender domain (SPF, DKIM, DMARC).
3. Send a test message.
4. Keep `{{ .ConfirmationURL }}` in the Confirm signup and Reset password templates.

### Google

1. In Google Cloud, create an OAuth client of type Web application.
2. Authorized JavaScript origins: `http://localhost:5173` and `https://aridia.vercel.app`. Add the universal link origin if you use one.
3. Authorized redirect URI: `https://[PROJECT-REF].supabase.co/auth/v1/callback`
4. While the consent screen is in Testing, add your Google account as a test user.
5. Supabase → Authentication → Providers → Google: paste the client ID and secret.
6. If Google returns a nonce error, turn on Skip nonce check.

The iOS and Android apps open Google in an in-app browser and return through `com.aridia.app://auth/callback`.

### Apple

Native iOS Sign in with Apple uses the bundle ID as the client ID.

1. Certificates, Identifiers & Profiles: enable Sign in with Apple on the App ID.
2. Create a Sign in with Apple key. Download the `.p8` once. Note the Key ID.
3. Supabase → Authentication → Providers → Apple:
   - Client IDs: the bundle ID, for example `com.aridia.app`
   - Secret: for native iOS you still configure the Apple provider. For optional web Sign in with Apple, create a Services ID, set the return URL to `https://[PROJECT-REF].supabase.co/auth/v1/callback`, and generate the client secret from the Team ID, Key ID, Services ID, and `.p8`.
4. If you want Sign in with Apple on the website, set `VITE_APPLE_WEB_SIGNIN=1` on Vercel. Leave it unset if the website should hide that button.

Account deletion for Apple users needs the delete-account function secrets in the next section so Apple tokens can be revoked.

### Delete-account function

The iOS app, Android app, and website call the `delete-account` Edge Function. Deploy it and set its secrets:

```
supabase functions deploy delete-account
```

Secrets the function reads:

| Secret | Purpose |
| --- | --- |
| `APPLE_TEAM_ID` | Apple Developer Team ID |
| `APPLE_KEY_ID` | Sign in with Apple key ID |
| `APPLE_PRIVATE_KEY` | Contents of the Sign in with Apple `.p8` |
| `APPLE_CLIENT_ID` | iOS bundle ID |
| `APPLE_WEB_CLIENT_ID` | Services ID, only if web Apple sign-in is enabled |

Supabase also injects the project URL and keys. If Apple secrets are missing, the account is still deleted, but the Apple token may not be revoked. The app then tells the user to stop using Sign in with Apple for Aridia in Apple Account settings.

## 5. Vercel, weather, and the website

The website is `https://aridia.vercel.app`. The iOS and Android apps call that origin for weather and city search (`https://aridia.vercel.app/api/weather` and `/api/geocode`). **Deploy the weather API before you expect weather to work in the native apps.** A TestFlight or Play build cannot use the Vite dev server. Web launch, rollback, and backups are in [web-launch.md](web-launch.md).

On the Vercel project, set:

| Name | Where it is used |
| --- | --- |
| `VITE_SUPABASE_URL` | Website build |
| `VITE_SUPABASE_ANON_KEY` | Website build |
| `VITE_SUPPORT_EMAIL` | Privacy and support pages |
| `VITE_DEVELOPER_NAME` | Privacy policy |
| `VITE_SITE_URL` | Optional. Defaults to `app.config.json` `siteUrl` |
| `OPENWEATHER_API_KEY` | Server only. Used by `/api/weather` and `/api/geocode`. Do not prefix with `VITE_`. |
| `ALLOWED_ORIGINS` | Optional extra CORS origins for the weather API, comma-separated |
| `VITE_SENTRY_DSN` | Optional crash reporting |
| `VITE_APPLE_WEB_SIGNIN` | Set to `1` only if web Apple sign-in is configured |
| `VITE_UNIVERSAL_LINK_DOMAIN` | Optional. Hostname only, no `https://` |
| `APPLE_TEAM_ID` | Used by the apple-app-site-association handler |

`OPENWEATHER_API_KEY` must be a server env var. The browser never receives it.

### Rotate the OpenWeather key

An OpenWeather key has been exposed in git history. Treat that key as public.

1. Create a new key in your OpenWeather account.
2. Subscribe the new key to **One Call API 4.0**. The weather helper tries One Call 4.0 first and falls back to One Call 3.0.
3. Put the new key in Vercel as `OPENWEATHER_API_KEY` and in your local `.env.local`.
4. Delete or disable the old key.

Until the new key is live, weather requests fail and the rest of the app still works.

### Universal links

Universal links are optional. Custom URL scheme `com.aridia.app://auth/callback` already handles OAuth return.

To open confirmation and reset links in the iOS app:

1. Choose a domain you control, for example the Vercel hostname or a custom domain.
2. Set `VITE_UNIVERSAL_LINK_DOMAIN` to that hostname, with no scheme.
3. Set `APPLE_TEAM_ID` on Vercel.
4. Run `npm run ios:configure` so the entitlements include Associated Domains, then rebuild the iOS app.
5. Confirm that `https://[DOMAIN]/.well-known/apple-app-site-association` returns JSON with `Content-Type: application/json`. That file is served by `api/apple-app-site-association.js`. `vercel.json` already sets the content type and keeps that path from being rewritten to `index.html`.

Apple's CDN caches this file. After the first deploy, reinstall the app on a device before testing.

## 6. Optional Sentry

Leave `VITE_SENTRY_DSN` empty to ship without crash reporting.

If you add a DSN:

1. Create a Sentry project and copy the DSN.
2. Set `VITE_SENTRY_DSN` on Vercel and in the iOS release workflow vars or secrets.
3. Users opt in under Settings → Share crash reports. Reporting stays off until they do.
4. `npm run ios:build` adds Crash Data to `ios/App/App/PrivacyInfo.xcprivacy` automatically. Add it to the App Privacy label yourself. See [privacy-answers.md](app-store/privacy-answers.md).

## 7. GitHub secrets and variables

Repo: `ethanwlai/aridia`. Settings → Secrets and variables → Actions.

### Secrets

| Name | Value |
| --- | --- |
| `ASC_KEY_ID` | App Store Connect API key ID |
| `ASC_ISSUER_ID` | Issuer ID from Users and Access → Integrations → App Store Connect API |
| `ASC_KEY_P8` | The `.p8` file contents, either raw PEM or base64 of that PEM |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon key |

Create a **team** App Store Connect API key. Give it the **Admin** role if you want automatic signing to create cloud-managed distribution certificates on a clean runner. App Manager can upload builds, but automatic signing on CI is more reliable with Admin.

Download the `.p8` once. Store it only in GitHub secrets and your password manager.

### Variables

| Name | Value |
| --- | --- |
| `APPLE_TEAM_ID` | 10-character Team ID |
| `VITE_SUPABASE_URL` | `https://[PROJECT-REF].supabase.co` |
| `VITE_SUPPORT_EMAIL` | `[YOUR SUPPORT EMAIL]` |
| `VITE_DEVELOPER_NAME` | `[YOUR NAME]` |
| `VITE_SITE_URL` | Optional. `https://aridia.vercel.app` |
| `VITE_UNIVERSAL_LINK_DOMAIN` | Optional hostname |
| `VITE_SENTRY_DSN` | Optional |

Empty optional values are fine. Release builds require support email and developer name because `ARIDIA_RELEASE=1`.

The iOS jobs use the GitHub-hosted runner label `xcode-27`.

## 8. Signing approach

The Xcode project uses automatic signing and entitlements for Sign in with Apple, Declared Age Range, and optional Associated Domains.

The release workflow does **not** store a distribution certificate or provisioning profile in GitHub. On the runner it:

1. Writes the App Store Connect API key to a temporary `.p8` file.
2. Archives with `CODE_SIGN_STYLE=Automatic`, `DEVELOPMENT_TEAM`, `-allowProvisioningUpdates`, `-authenticationKeyPath`, `-authenticationKeyID`, and `-authenticationKeyIssuerID`.
3. Sets `CURRENT_PROJECT_VERSION` to `github.run_number`.
4. Exports with method `app-store-connect` and destination `upload`, using the same API key.
5. Deletes the key file and related paths even if the job fails.

This is a better fit than manual cert + profile secrets here because Associated Domains can turn on or off with `VITE_UNIVERSAL_LINK_DOMAIN`. A stored profile would go stale whenever entitlements change. Automatic signing asks Apple for a profile that matches the current entitlements.

The runner has no Apple ID signed in. The API key is what lets `xcodebuild` talk to Apple. After the first successful upload, confirm in App Store Connect that the build appears under TestFlight.

Manual signing is still possible if you prefer: create an Apple Distribution certificate and an App Store profile that includes every entitlement, store the `.p12`, its password, and the `.mobileprovision` as secrets, and change the workflow. That path is more work each time a capability changes, so it is not what the workflow uses.

## 9. First local build on a Mac

```
npm ci
npm run ios:build
npx cap open ios
```

`ios:build` needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the environment or `.env.local`. A release-style local build also needs `ARIDIA_RELEASE=1`, `VITE_SUPPORT_EMAIL`, and `VITE_DEVELOPER_NAME`.

In Xcode, select your team, pick a simulator or a device, and run. For a device, the phone must be registered if you use development signing. For TestFlight, use Product → Archive, or run the GitHub workflow.

Capacitor 9 uses Swift Package Manager. There is no CocoaPods `Podfile` to install.

## 10. App icon and splash

1. Create a square source image with no transparency, at least 1024 × 1024.
2. Save it as `assets/icon-source.png`.
3. Run `npm run assets`.

That script writes the iOS icon and splash images. Update `public/favicon.png` separately if the website icon should match. Check the home screen icon on a device; Simulator can hide cropping mistakes.

## 11. Screenshots

Local browser captures:

```
npm run screenshots
```

That writes into `store/screenshots`, which Git ignores. It uses sample data and the same scene names as the store listing.

Simulator captures on a Mac, or in the **iOS screenshots** workflow:

```
npm run ios:build:screenshots
bash scripts/simulator-screenshots.sh
```

The workflow builds the screenshot app, boots simulators, injects each scene, and uploads artifacts.

Scenes: calendar, week, month, tasks, create.

Devices the CI job tries to capture:

| Slot | Size | Notes |
| --- | --- | --- |
| 6.3" iPhone | 1206 × 2622 | Required |
| 6.9" iPhone | 1320 × 2868 | Optional override |
| iPhone Duo outer | 1398 × 2034 | Required starting April 2027 for apps built with the iOS 27.1 SDK or later |
| iPhone Duo inner | 2007 × 2853 | Same deadline |
| 13" iPad | 2064 × 2752 | Required because the app runs on iPad |

The job skips a missing simulator with a warning. iPhone Duo needs Xcode 27.1 or later. The inner display stays black while the simulator is folded. If the CI inner shots are missing, open the Duo in Device Hub, unfold it, and capture that size by hand.

App Store Connect rejects screenshots with an alpha channel. If an upload is rejected, export the PNGs as JPEG or flatten them.

Status bar time in CI captures is 9:41.

## 12. App Store Connect metadata

Fill in:

- Listing fields from [listing.md](app-store/listing.md)
- Privacy answers from [privacy-answers.md](app-store/privacy-answers.md)
- Age rating from [age-rating.md](app-store/age-rating.md)
- Review notes from [review-notes.md](app-store/review-notes.md)
- Screenshots
- Export compliance: the app Info.plist sets `ITSAppUsesNonExemptEncryption` to false. Confirm that still matches the build you upload. HTTPS and Apple sign-in are the usual exempt uses.

## 13. Device test checklist

These checks need a real iPhone or iPad. They could not be verified on Windows.

- Install from TestFlight. Confirm the icon, splash, and display name.
- Continue as guest. Create a task. Force-quit and reopen. The guest calendar should still be there.
- Sign up with email. Confirm that the confirmation email arrives through custom SMTP. Open the link. If universal links are on, the link should open the app when it is installed.
- Sign in with Google. Finish in the in-app browser and return to the calendar.
- Sign in with Apple. First sign-in should be able to share a name. Later sign-ins should still work.
- Reset a password from the email link.
- Create, edit, complete, and delete tasks and events. Try day, week, month, and year views.
- Move the motivation slider and confirm the task order changes.
- Auto Schedule a task with a deadline.
- Turn on airplane mode, edit the calendar, reconnect, and confirm sync.
- Settings → weather: leave it off first. Then use location, then a city search. Confirm the forecast appears. Location permission should be approximate.
- Settings → Upcoming reminders: leave off first. Turn on, allow notifications, and confirm a notice about 10 minutes before a timed item.
- If Sentry is enabled, confirm crash reports stay off until the Settings toggle is on.
- Account deletion: menu → Account → Delete account. Confirm the account cannot sign in again. For Apple, confirm the extra Apple prompt.
- Sign in on a second device and confirm the calendar matches.
- iPad: rotate if you want landscape, open the task list, create an item.
- If you have iPhone Duo, check both the outer and inner displays.
- Where age assurance is required, try account creation and confirm a too-young range is blocked.
- VoiceOver: sign in, create a task, open Settings.

## 14. After the first upload

- TestFlight builds expire after **90 days**. Upload a new build before testers lose access.
- Starting **April 2027**, apps uploaded to App Store Connect must be built with the **iOS 27 SDK** or later. The `xcode-27` workflow already uses that SDK. Local archives must use Xcode 27 as well.
- Starting April 2027, iPhone Duo screenshots are required for apps built with the iOS 27.1 SDK or later.
- Age rating answers must include Shared Location and Dating and Relationships. Every app needs those declarations by January 12, 2027.

## 15. Local env file

Copy `.env.example` to `.env.local` and fill in the values. See that file for the full list. Do not commit `.env.local`.

## 16. Google Play Console

1. Create a Play Console developer account at [play.google.com/console](https://play.google.com/console). You must be 18 or older. The registration fee is a one-time US$25.
2. Choose a personal or organization account. A personal account is simpler if you do not already have a company with a D-U-N-S number. Personal accounts created after November 13, 2023 must finish the closed test in [closed-testing.md](play-store/closed-testing.md) before production.
3. Complete identity verification. Personal accounts also need device verification in the Play Console mobile app.
4. Create the app:
   - App name: use [play-store/listing.md](play-store/listing.md)
   - Default language: English
   - App or game: App
   - Free or paid: Free
5. The package name must match `appId` in `app.config.json` (`com.aridia.app` unless you changed it).

## 17. Android package, signing, and first bundle

The Android project targets API 37 and requires Android 8 or later.

1. Install Android Studio or the Android SDK command-line tools, plus JDK 21.
2. Create an upload keystore and keep an offline backup. Do not commit the keystore.

```
keytool -genkeypair -v -keystore aridia-upload.keystore -alias aridia -keyalg RSA -keysize 2048 -validity 10000
```

3. Set these only in your shell or CI secrets, never in git:
   - `ANDROID_KEYSTORE_PATH`
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEY_ALIAS`
   - `ANDROID_KEY_PASSWORD`
4. Run `npm run android:bundle`. Without a keystore, the script builds a debug bundle for local checks. With a keystore, it builds a signed release bundle.
5. In Play Console, create the app, then upload the first AAB to Internal testing. New apps use Play App Signing. Keep your upload key; Google holds the app signing key.
6. After the first upload, copy the **app signing key** SHA-256 fingerprint from Play Console → Test and release → Setup → App signing. You need that fingerprint for App Links.

Windows can build Android locally. A physical Android phone is still required for sign-in, notifications, location, and the back button.

## 18. Play Console app content

Fill in:

- Listing fields and graphics from [play-store/listing.md](play-store/listing.md)
- Data safety from [play-store/data-safety.md](play-store/data-safety.md)
- Content rating from [play-store/content-rating.md](play-store/content-rating.md)
- Review notes and demo account from [play-store/review-notes.md](play-store/review-notes.md)
- Privacy policy: `https://aridia.vercel.app/privacy`
- Account deletion URL: `https://aridia.vercel.app/delete-account`
- Ads: No
- Target audience: 13 and older, not Designed for Families

`https://aridia.vercel.app/delete-account` must stay publicly reachable. Signed-out users can sign in there and delete the account, or email support.

## 19. Android App Links

App Links are optional. The custom scheme `com.aridia.app://auth/callback` already handles Google sign-in return.

To open confirmation and reset links in the Android app:

1. Set `VITE_UNIVERSAL_LINK_DOMAIN` to the hostname, with no scheme.
2. Set `ANDROID_SHA256_CERT_FINGERPRINTS` on Vercel to the Play app signing SHA-256 fingerprint.
3. Run `npm run android:configure`, then rebuild.
4. Confirm that `https://[DOMAIN]/.well-known/assetlinks.json` returns JSON.

## 20. Android device test checklist

These checks need a real Android phone. They cannot be finished from the Windows emulator alone if no emulator image is installed.

- Install a debug or internal-testing build. Confirm the icon, splash, and display name.
- Continue as guest. Create a task. Force-stop and reopen. The guest calendar should still be there.
- Sign up with email. Open the confirmation link.
- Sign in with Google. Finish in the in-app browser and return to the calendar.
- Use the system Back button to close a create sheet, the drawer, and Settings.
- Rotate the phone and a tablet or foldable if you have one. The calendar should fill the window and keep the current view.
- Settings → weather: leave it off first. Then use location, then a city search. Location permission should be approximate.
- Settings → Upcoming reminders: turn on, allow notifications, and confirm a notice about 10 minutes before a timed item.
- Account deletion: menu → Account → Delete account. Also open `/delete-account` in Chrome, sign in, and confirm deletion works without the app.
- TalkBack: sign in, create a task, open Settings.

## 21. After the first Play upload

- Personal accounts: keep at least 12 closed testers opted in for 14 continuous days, then apply for production.
- Starting **January 27, 2027**, apps that request precise location must meet the location minimum-scope policy. Aridia requests coarse location only.
- Starting **April 2027**, new apps and updates must meet Tier 3 adaptive quality and include foldable screenshots.
- Starting **August 2027**, new apps and updates must target API 37. This project already targets API 37.
