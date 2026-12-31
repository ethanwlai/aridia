# App Store listing

Paste these values into App Store Connect. Counts were checked with `node scripts/ci-listing-lengths.mjs`.

The plain name **Aridia** is already used by another developer on the App Store. Do not submit that name. The home screen can still say Aridia (`appName` in `app.config.json`); the store name is a separate field.

## Name

Limit: 30 characters. **22 characters.**

<!-- listing:name -->
Aridia: Energy Planner
<!-- /listing:name -->

Other names that fit the limit if this one is taken:

- Aridia Planner (14 characters)
- Aridia: Daily Planner (20 characters)
- Aridia Energy Planner (21 characters)

## Subtitle

Limit: 30 characters. **28 characters.**

<!-- listing:subtitle -->
Tasks that match your energy
<!-- /listing:subtitle -->

## Promotional text

Limit: 170 characters. **136 characters.** You can change this without a new build.

<!-- listing:promo -->
Set how motivated you feel and Aridia reorders your day. Auto-schedule tasks, see weather on your calendar, and keep everything in sync.
<!-- /listing:promo -->

## Keywords

Limit: 100 bytes. **81 bytes.** Comma-separated, no spaces. Do not repeat the app name.

<!-- listing:keywords -->
calendar,tasks,todo,planner,schedule,agenda,energy,motivation,week,month,reminder
<!-- /listing:keywords -->

## Description

Limit: 4000 characters. **940 characters.**

<!-- listing:description -->
Aridia is a calendar and task planner that changes with how you feel.

Set your motivation for the day. Aridia reorders your tasks so the work that fits your energy comes first. Give each task an energy level when you create it, then use Auto Schedule to place it in the next open time before the deadline.

See your schedule in day, week, month, and year views. Create tasks and events, add notes, and mark work complete. Pinch to zoom the calendar. Keep a guest calendar on this device, or sign in with email, Google, or Apple to sync across devices. Your calendar stays available offline, and changes sync when you reconnect.

Optional weather shows the forecast next to your day. Optional reminders notify you 10 minutes before timed tasks and events. Both stay off until you turn them on in Settings.

Accounts are for people 13 and older. You can delete your account at any time from Account in the menu.

No ads. No in-app purchases.
<!-- /listing:description -->

## Category

- Primary: Productivity
- Secondary: Lifestyle

## URLs

| Field | URL |
| --- | --- |
| Privacy Policy URL | https://aridia.vercel.app/privacy |
| Support URL | https://aridia.vercel.app/support |
| Marketing URL | https://aridia.vercel.app |

Support pages need a way to contact you. Set `VITE_SUPPORT_EMAIL` before a release build so the support page can show that address.

## Copyright

`2026 [YOUR NAME]`  
Use the year you first publish and the legal name of the person or company that owns the app.

## Screenshots

Apple currently requires at least one screenshot for iPhone with Dynamic Island (medium display), 1206 × 2622. Because Aridia runs on iPad, also upload at least one 13-inch iPad screenshot, 2064 × 2752.

Capture them with `npm run screenshots` into `store/screenshots`, or with the **iOS screenshots** GitHub Actions job. See [setup-guide.md](../setup-guide.md).

## What's New

Not used on the first version. Later versions need this field, up to 4000 characters.
