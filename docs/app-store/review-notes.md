# App Review notes

Paste this into App Store Connect → the iOS version → App Review Information → Notes. Fill in the demo account before you submit. The notes field can hold up to 4000 bytes.

```
Aridia is a calendar and task planner. People can use it as a guest or with an account.

Demo account
Email: [DEMO ACCOUNT EMAIL]
Password: [DEMO ACCOUNT PASSWORD]

On the first screen, tap Sign in and enter the email and password. You can also create a new account; Confirm email is on, so a new account must open the confirmation email.

Guest mode
On the first screen, choose Continue as guest. Guest tasks stay on this device. No account is required to review the calendar, views, motivation slider, or Auto Schedule.

Account deletion
Sign in, open the menu at the top of the sidebar or header, choose Account, then Delete account. This permanently deletes the account and its calendar. If the account uses Sign in with Apple, the app asks for Apple confirmation so the Apple token can be revoked.

Sign in with Apple and Google
Both are available on the sign-in screen. Sign in with Apple uses the native Apple sheet.

Age
Accounts are for people 13 and older. Where the law requires it, the app asks Apple for an age range before creating an account.

Weather
Weather is off by default. To turn it on, open the menu, choose Settings, then Use my location or search for a city. Location is approximate and used only for the forecast.

Reminders
Reminders are off by default. In the iOS app, open Settings and turn on Upcoming reminders. The app then asks for notification permission and can notify 10 minutes before timed items.

Crash reports
If a crash-report setting appears in Settings, it is off until the user turns it on.

Purchases
The app has no in-app purchases, subscriptions, or ads.

Contact
[YOUR SUPPORT EMAIL]
https://aridia.vercel.app/support
https://aridia.vercel.app/privacy
```

## Sign-in required

Aridia can be reviewed in guest mode, but reviewers still need a working account to check sync and deletion. Turn **Sign-in required** on and enter the same demo email and password.

Create the demo account in production before you submit. Confirm the email. Do not use a personal inbox that you might lose access to.

## Contact fields

Use your own name, email, and phone number. Do not invent a contact. Phone numbers must include a country code, for example `+[COUNTRY CODE] [NUMBER]`.
