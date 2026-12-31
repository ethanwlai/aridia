# Age rating

Answer Apple's questionnaire in App Store Connect: Apps → your app → App Information → Set Up Age Ratings.

These answers follow Apple's [Age ratings values and definitions](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/) as published for the questionnaire that includes Shared Location and Dating and Relationships (added November 16, 2026; required for every app by January 12, 2027).

Aridia accounts are for people 13 and older. After Apple calculates a rating, choose **Override to Higher Age Rating** and set **13+**. Apple requires an override when the app's own age rule is higher than the calculated rating. Do not choose Made for Kids.

## In-App Controls

| Question | Answer | Why |
| --- | --- | --- |
| Parental Controls | No | The app has no parental monitoring or restriction tools. |
| Age Assurance | Yes | Where the law requires it, the iOS app uses Apple's Declared Age Range API before creating an account. The result is not stored or sent to Aridia. |

## Capabilities

| Question | Answer | Why |
| --- | --- | --- |
| Unrestricted Web Access | No | The app opens specific pages, such as sign-in, privacy, and support. It is not a browser. |
| User-Generated Content | No | Tasks and events stay on the user's device or account. They are not posted to a public feed. |
| Social Media | No | No feed, likes, comments, or shares. |
| Social Media Disabled for Users Under 13 | No | There is no social media feature. If App Store Connect hides this question when Social Media is No, leave it unanswered. |
| Messaging and Chat | No | Users cannot message each other. |
| Shared Location | No | Optional weather uses location only to look up a forecast. Location is not shared with another person or group. |
| Advertising | No | No ads. |

## Mature Themes

| Question | Answer |
| --- | --- |
| Profanity or Crude Humor | None |
| Horror/Fear Themes | None |
| Alcohol, Tobacco, or Drug Use or References | None |
| Dating and Relationships | No |

## Medical or Wellness

| Question | Answer | Why |
| --- | --- | --- |
| Medical or Treatment Information | None | The app does not diagnose or give treatment advice. |
| Health or Wellness Topics | No | The motivation slider reorders tasks. It is not calorie, diet, or exercise advice. |

## Sexuality or Nudity

| Question | Answer |
| --- | --- |
| Mature or Suggestive Themes | None |
| Sexual Content or Nudity | None |
| Graphic Sexual Content and Nudity | None |

## Violence

| Question | Answer |
| --- | --- |
| Cartoon or Fantasy Violence | None |
| Realistic Violence | None |
| Prolonged Graphic or Sadistic Realistic Violence | None |
| Guns or Other Weapons | None |

## Chance-Based Activities

| Question | Answer |
| --- | --- |
| Gambling | No |
| Simulated Gambling | None |
| Contests | None |
| Loot Boxes | No |

## Age Categories and Override

- Age Categories: Not Applicable for Made for Kids
- Override: **Override to Higher Age Rating → 13+**
- Age Suitability URL: optional. You can use https://aridia.vercel.app/privacy

With these answers Apple will likely calculate 4+, because Age Assurance does not raise the rating by itself. The 13+ override is what matches the account policy.

On devices running iOS earlier than 26, App Store Connect also shows the older global rating scale. The 13+ override still applies.

If you later add public sharing, chat, or location sharing, answer the questionnaire again before you submit.
