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

- **Email address:** only when the user adds one, to link the pass to an email and sign in with a 6-digit code. Optional. Build 2 hides every email form (web accounts are not open yet), so build 2 collects no email. Declaring it anyway is safe and matches the privacy manifest, so the label does not need to change when accounts open.
- **Purchase history:** with an active pass, build 2 sends the signed App Store purchase record to `/api/questions` to fetch the sets from the server. Today that call gets a 404 and the app uses the sets bundled in it. Later, the pass can also follow the user's email.

## Tracking

No. The app does not track users across other companies' apps or websites. No App Tracking Transparency prompt.

## Privacy policy URL

Still needed. https://ontarioexterns.ca/privacy returned 404 on 2026-12-03. Apple requires a live privacy policy URL before you can submit.
