# Aridia docs

These notes cover App Store submission and the manual setup that the code cannot do for you.

## Start here

- [Setup guide](setup-guide.md) — every account, dashboard, and device step the owner must do.

## App Store

- [Listing copy](app-store/listing.md) — name, subtitle, description, keywords, URLs, and length counts.
- [Privacy answers](app-store/privacy-answers.md) — App Privacy nutrition label, matching the privacy manifest.
- [Age rating](app-store/age-rating.md) — questionnaire answers and the 13+ override.
- [Review notes](app-store/review-notes.md) — notes for App Review, including guest mode and account deletion.

## Automation

- Web checks: `.github/workflows/ci.yml` runs `npm ci`, lint, test, and build on every push and pull request.
- TestFlight: `.github/workflows/ios-release.yml` builds a signed iOS app and uploads it. Signing uses automatic provisioning with an App Store Connect API key. See the setup guide for why that approach was chosen.
- Screenshots: `.github/workflows/ios-screenshots.yml` runs `scripts/simulator-screenshots.sh` on a Mac runner.
- Performance: `node scripts/profile-calendar.mjs http://localhost:4173` times the week view with 1,800 sample items. Start the app first with `npm run build` and `npm run preview`.

Local env names are listed in `.env.example`. Copy that file to `.env.local`. Never commit secrets.
