# App Privacy answers (enter by hand in App Store Connect)

The App Store Connect API cannot write the App Privacy section. Enter these in App Store Connect > App Privacy.

They match `ios/ExternInsider/PrivacyInfo.xcprivacy`.

## Do you or your third-party partners collect data from this app?

Yes.

## Data types

| Data type | Used for | Linked to the user | Used for tracking |
|---|---|---|---|
| Contact Info > Email Address | App Functionality | Yes | No |
| Purchases > Purchase History | App Functionality | Yes | No |

Nothing else is collected. No other data types, no third-party advertising, no analytics SDK in the app.

## Why

- **Email address:** only when the user adds one, to link the pass to an email and sign in with a 6-digit code. Optional.
- **Purchase history:** the pass purchase is checked on the server so the pass can follow the user's email. Only when the user adds an email.

## Tracking

No. The app does not track users across other companies' apps or websites. No App Tracking Transparency prompt.

## Privacy policy URL

Still needed. https://ontarioexterns.ca/privacy returned 404 on 2026-12-03. Apple requires a live privacy policy URL before you can submit.
