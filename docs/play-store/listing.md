# Google Play listing

Paste these values into Play Console → Grow users → Store presence → Main store listing. Counts are checked with `node scripts/ci-listing-lengths.mjs`.

The home screen name is Aridia (`appName` in `app.config.json`). The store name can match the App Store listing.

## Name

Limit: 30 characters.

<!-- listing:name -->
Aridia: Energy Planner
<!-- /listing:name -->

## Short description

Limit: 80 characters.

<!-- listing:short -->
Tasks that match your energy. Plan the day around how you feel.
<!-- /listing:short -->

## Full description

Limit: 4000 characters.

<!-- listing:description -->
Aridia is a calendar and task planner that changes with how you feel.

Set your motivation for the day. Aridia reorders your tasks so the work that fits your energy comes first. Give each task an energy level when you create it, then use Auto Schedule to place it in the next open time before the deadline.

See your schedule in day, week, month, and year views. Create tasks and events, add notes, and mark work complete. Pinch to zoom the calendar. Keep a guest calendar on this device, or sign in with email or Google to sync across devices. Your calendar stays available offline, and changes sync when you reconnect.

Optional weather shows the forecast next to your day. Optional reminders notify you 10 minutes before timed tasks and events. Both stay off until you turn them on in Settings.

Accounts are for people 13 and older. You can delete your account at any time from Account in the menu, or from https://aridia.vercel.app/delete-account.

No ads. No in-app purchases.
<!-- /listing:description -->

## Category

- App or game: App
- Category: Productivity
- Tags: Calendar, Task list

## Contact and URLs

| Field | URL |
| --- | --- |
| Privacy Policy | https://aridia.vercel.app/privacy |
| Support / website | https://aridia.vercel.app/support |
| Account deletion | https://aridia.vercel.app/delete-account |

Support pages need a way to contact you. Set `VITE_SUPPORT_EMAIL` before a release build so the support page can show that address.

## Graphics

Generate these with `npm run assets` and `npm run screenshots`.

| Asset | Spec |
| --- | --- |
| App icon | 512 × 512, 32-bit PNG with alpha. File: `store/play/icon-512.png` |
| Feature graphic | 1024 × 500, JPEG or 24-bit PNG, no alpha. File: `store/play/feature-graphic.png` |
| Phone screenshots | At least 2. Files: `store/screenshots/android-phone` and `android-phone-xl` |
| Tablet screenshots | Optional for first launch, recommended. `android-tablet-7`, `android-tablet-10` |
| Foldable screenshots | Required for new apps and updates starting April 2027. `android-fold-inner-1x1`, `android-fold-inner-4x3`, `android-fold-outer-10x16` |

Phone screenshots must have each side between 320 px and 3840 px. Foldable screenshots must have each side between 960 px and 3840 px.

## What's new

Not used on the first version. Later versions need this field.
