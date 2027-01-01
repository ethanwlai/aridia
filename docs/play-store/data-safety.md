# Data safety answers

These answers match the current app behavior and the privacy policy. Enter them in Play Console → Policy → App content → Data safety.

Aridia does not sell data, does not show ads, and does not use the advertising ID.

Privacy Policy URL: https://aridia.vercel.app/privacy

Account deletion URL: https://aridia.vercel.app/delete-account

## Does your app collect or share user data?

Yes, collect. No, not shared with other companies for their own purposes. Service providers process data only to run Aridia.

## Data types to declare

For every type below:

- Collected: Yes
- Shared: No
- Processed ephemerally: No, except approximate location used only to fetch a forecast
- Required or optional: see the table
- Purpose: App functionality
- Users can request deletion: Yes

| Play type | Required? | Why |
| --- | --- | --- |
| Personal info → Email address | Required for accounts | Account sign-in. Guests do not send an email. |
| Personal info → Name | Optional | Google or Apple may share a name at sign-in. |
| Personal info → User IDs | Required for accounts | Supabase account id, used to store and sync the calendar. |
| Photos and videos → Photos | Optional | Only if Google sign-in stores a profile photo URL. Confirm this against the live Supabase user record before you submit. |
| Location → Approximate location | Optional | Weather. Coordinates are rounded to about 1 km, or taken from a city the user picks. Weather stays off until the user turns it on. |
| App activity → Other user-generated content | Required for accounts | Task and event titles, notes, dates, times, energy, and priority. |
| App info and performance → Crash logs | Optional | Only if `VITE_SENTRY_DSN` is set and the user turns on Share crash reports. |

Guest calendars stay on the device and are not collected.

Search history, reminder schedules, and settings stay on the device.

The age-range check stays in memory and is not sent to Aridia.

## Data types not declared

Leave these off unless the product changes:

- Precise location. The Android app requests coarse location only.
- Contacts, microphone, files, calendar, health, financial, messages, browsing history, installed apps.
- Device or other IDs, unless you later decide that long-lived server IP logs count as collection.

## Security practices

- Data is encrypted in transit: Yes
- Users can request that data is deleted: Yes
- Independent security review: No
- Committed to Play Families policy: No. The app is not designed for children.

## Account deletion

- Users can delete their account in the app: Yes. Menu → Account → Delete account.
- Users can request deletion on the web: Yes. https://aridia.vercel.app/delete-account
- Deleted data: account, synced calendar, and local copies after sign-out or deletion.
- Retained data: provider backups expire on their normal schedule. Say that in the privacy policy.

## If Sentry is enabled

Add crash logs as optional, not shared, app functionality. Update the privacy policy if the DSN is present. The in-app policy already mentions crash reports when a DSN is present.
