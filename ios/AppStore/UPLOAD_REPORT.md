# App Store upload report: Extern Insider Ontario 1.0

Date: 2026-12-03. Branch `feat/extern-insider-pass`. Build 2 is attached. Nothing was submitted for review.

Re-check any time with `node ios/AppStore/scripts/verify.mjs` (GET requests only).

## What is in App Store Connect now

- App: Extern Insider Ontario, bundle io.github.rajanchavada.externinsider, SKU externinsider001, primary locale **en-CA**
- Primary category: **EDUCATION**. Age rating: **FOUR_PLUS**
- App info en-CA and en-US: name "Extern Insider Ontario", subtitle "Clinical extern jobs", privacyPolicyUrl **empty**
- Version 1.0: state PREPARE_FOR_SUBMISSION, releaseType **MANUAL**, copyright "2026 Rajan Chavada", build attached: **1.0.0 (2)**, id 437501dc-6d69-4748-b1dd-c146790eae1a
- Version text en-CA and en-US: description 2085 chars, keywords 100 chars, promo 146 chars, support and marketing https://ontarioexterns.ca
  - Screenshots APP_IPHONE_67: 5 per locale, all COMPLETE: 01-practice-sets, 02-questions-general, 03-practice-set-general, 04-guide, 05-alerts-settings. The 5 old ones were deleted from both locales.
- App Review details: **not set**
- App price: free (0.0 in CAN). Availability: 174 territories, China mainland off, new territories on
- IAP io.github.rajanchavada.externinsider.pass: **READY_TO_SUBMIT**, NON_CONSUMABLE, review note updated for build 2
  - en-CA and en-US: "Extern Insider Pass" / "One-time pass for interview practice"
  - Price: 9.99 in CAN. Availability: 174 territories, China off
  - Review screenshot: replaced with the new paywall (3 benefits, no sign-in link), COMPLETE
- Builds: 1.0.0 (2) **VALID**, uploaded 2026-12-03T12:34:25-08:00. 1.0.0 (1) VALID, no longer attached. Both show `usesNonExemptEncryption: false`.

## What changed in build 2

- **Real pass content.** 7 general practice sets (10 questions each, 4 free, 3 to 5 answer tips per question) and a written extern interview guide (9 sections). They are general practice for any Ontario hospital, not any hospital's actual questions. A separate read-only review is in `docs/product/build-log/content-review-2026-12-03.md` (12 fixes accepted). The resume and cover letter templates were removed everywhere.
- **Bundled in the app.** `pass-content.json` (all 7 sets plus the guide) ships inside the app. A pass bought in the App Store opens it with no server and no account.
- **Server address.** Release now sets `EI_SITE_URL` and `EI_API_BASE_URL` to https://ontarioexterns.ca (in `ios/Config.example.xcconfig`, Release only). Debug stays empty.
- **No dead features.** Web sign-in, add email, the account section and delete account are hidden while `auth.webAccountsOpen` is false in the contract. The daily 8 a.m. roundup promise and the postal address placeholder are gone. The notification screen only promises what the app does: a reminder at 9 a.m. the day before a saved posting closes.
- **Listing.** New slides show only dateless screens with no SAMPLE tags, no prices and no notes. The description paragraph about the pass now names what it opens. Name, subtitle, keywords and promo text are unchanged.

## Live site check (GET only, 2026-12-03)

| Path | Status |
|---|---|
| `/` | 200 |
| `/feed/v1/postings.json` | 200 (the app reads the live feed) |
| `/privacy`, `/terms` | **404** |
| `/api/questions`, `/api/guide`, `/api/pass` | 404 (the API is not deployed) |
| `/questions/v1/index.json` | 404 (the app does not need it: the public index is bundled) |

The API being down does not break anything in build 2. The only server call the app makes is `GET /api/questions` for a pass holder. It gets a 404 and the app uses the bundled sets.

## Tests (all on this branch, 2026-12-03)

- `npm test`: **275 of 275 passed**
- `node scripts/check-data.mjs`: passed
- iOS on iPhone 16 Pro Max simulator: **23 unit tests passed** (including a StoreKit test purchase with `Products.storekit` that opens the bundled sets and guide with no server), **8 UI tests passed** (0 unexpected failures; the VoiceOver reading-order check has expected failures that were already marked before this work)
- Release archive checked: version 1.0.0 (2), both URLs set, `pass-content.json` has 7 sets (0 samples) and 9 guide sections, no Debug sample files

## What a reviewer sees

**Buying the pass:**
1. More > Your Pass > See the pass (or Practice question sets > See the pass). The paywall shows the App Store price, 3 benefits and Restore Purchases. There is no sign-in link.
2. Apple's purchase sheet. After it, a success screen with "Open practice questions" (no add-email card).
3. That button opens Practice sets: all 7 sets open in full with tips. The interview guide opens from the same screen and from More. The Interview and Offer stages unlock on saved postings.
4. All of this works offline and with no account.

**Tapping sign-in:** there is nothing to tap. No sign-in link on the paywall, no account section in More, and Restore Purchases shows an App Store message with no web sign-in. The review notes say web sign-in is not in this version.

**One thing a reviewer can hit:** the privacy links (More, Alerts, the notification screen) open https://ontarioexterns.ca/privacy, which returns 404 (owner step 1).

## How it got there

- Copy: `ios/AppStore/metadata/metadata.json`, checked by `scripts/check-metadata.mjs` (all limits ok).
- Slides: `ios/AppStore/screenshots/6.9/` (5 PNGs, 1320x2868, no alpha), built from Debug captures in `screenshots/raw/` by `scripts/make-slides.mjs`. The same script writes the IAP review screenshot.
- Upload: `scripts/upload.mjs localizations screenshots iapLocalization iapScreenshot`. It now deletes screenshots that are no longer in the folder or have changed, and replaces the IAP review screenshot when the file changes.
- Build: Release archive with automatic signing and the API key, uploaded with `xcodebuild -exportArchive` (destination upload), then attached to version 1.0 with the API.

## Still missing before submit (owner steps)

1. **Privacy policy URL.** https://ontarioexterns.ca/privacy returns 404. The repo page is a draft for a lawyer to review (O-008). Apple will not accept a submission without it. Publish it, then set it in App Information for en-CA and en-US. The in-app privacy links open the same page.
2. **App Privacy answers.** The API can't set these. Enter the answers in `metadata/app_privacy.md` (updated for build 2: no email is collected in this build, but declaring it is safe).
3. **App Review details.** The API needs a contact phone in `+1 ...` format. Add your phone, then paste `metadata/review_notes.txt` into Notes. No demo account is needed.
4. **Confirm export compliance.** App Store Connect shows `usesNonExemptEncryption: false` from the upload. The app only uses HTTPS and Apple's frameworks, so "No" looks right. Confirm it.
5. **Add the pass to the version.** On the version page, under In-App Purchases, select "Extern Insider Pass". A first in-app purchase must be submitted with an app version.
6. **Before the web pass launches:** load the question sets into the database with `scripts/seed-questions.mjs`, and deploy the API. Not needed for the iPhone app.

## Notes

- **The repo is public** (RajanChavada/ontario-extern-tracker). After this push, the full paid sets and guide are readable on GitHub. The app bundle also holds them as plain JSON. Make the repo private, or accept this.
- From April 2027, uploads must use the iOS 27 SDK. Build 2 uses iOS 26.2 (Apple's upload warning says the same).
- Build 1 stays in App Store Connect as VALID but is no longer attached. Nothing needs to be done with it.
