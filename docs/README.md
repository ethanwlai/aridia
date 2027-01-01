# Aridia docs

These notes cover App Store and Google Play submission and the manual setup that the code cannot do for you.

## Start here

- [Setup guide](setup-guide.md) — every account, dashboard, and device step the owner must do.
- [Web launch](web-launch.md) — production hosting, custom domain, rollback, and backups.

## App Store

- [Listing copy](app-store/listing.md) — name, subtitle, description, keywords, URLs, and length counts.
- [Privacy answers](app-store/privacy-answers.md) — App Privacy nutrition label, matching the privacy manifest.
- [Age rating](app-store/age-rating.md) — questionnaire answers and the 13+ override.
- [Review notes](app-store/review-notes.md) — notes for App Review, including guest mode and account deletion.

## Google Play

- [Listing copy](play-store/listing.md) — name, short description, full description, URLs, and graphics.
- [Data safety](play-store/data-safety.md) — Play Console Data safety answers, including account deletion.
- [Content rating](play-store/content-rating.md) — IARC questionnaire and 13+ target audience.
- [Review notes](play-store/review-notes.md) — notes for Play review, including guest mode and account deletion.
- [Closed testing](play-store/closed-testing.md) — the 12-tester / 14-day requirement for new personal accounts.

## Automation

- Web checks: `.github/workflows/ci.yml` runs `npm ci`, lint, test, listing lengths, and build on every push and pull request.
- TestFlight: `.github/workflows/ios-release.yml` builds a signed iOS app and uploads it. Signing uses automatic provisioning with an App Store Connect API key. See the setup guide for why that approach was chosen.
- Android bundle: `.github/workflows/android-release.yml` builds an AAB. If upload-key secrets are set, the release bundle is signed. Otherwise the workflow builds a debug bundle.
- Screenshots: `npm run screenshots` captures App Store and Play sizes. `.github/workflows/ios-screenshots.yml` runs `scripts/simulator-screenshots.sh` on a Mac runner.
- Performance: `node scripts/profile-calendar.mjs http://localhost:4173` times the week view with 1,800 sample items. Start the app first with `npm run build` and `npm run preview`.

Local env names are listed in `.env.example`. Copy that file to `.env.local`. Never commit secrets.
