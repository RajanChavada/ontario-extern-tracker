# App Store upload report: Extern Insider Ontario 1.0

Date: 2026-12-03. Branch `feat/extern-insider-pass`. Nothing was submitted for review.

Re-check any time with `node ios/AppStore/scripts/verify.mjs` (GET requests only).

## What is in App Store Connect now

- App: Extern Insider Ontario, bundle io.github.rajanchavada.externinsider, SKU externinsider001, primary locale **en-CA**
- Primary category: **EDUCATION**. Age rating: **FOUR_PLUS**
- App info en-CA: name "Extern Insider Ontario", subtitle "Clinical extern jobs", privacyPolicyUrl **empty**
- App info en-US: name "Extern Insider Ontario", subtitle "Clinical extern jobs", privacyPolicyUrl **empty**
- Version 1.0: state PREPARE_FOR_SUBMISSION, releaseType **MANUAL**, copyright "2026 Rajan Chavada", build attached: 8b5d233b-5d30-4f09-b318-e4b9df56ebdd
- Version text en-US: description 1887 chars, keywords 100 chars, promo 146 chars, support https://ontarioexterns.ca, marketing https://ontarioexterns.ca
  - Screenshots APP_IPHONE_67: 5, states COMPLETE (01-home.png, 02-posting-detail.png, 03-posting-detail-talent-pool.png, 04-saved-tracker.png, 05-practice-set.png)
- Version text en-CA: description 1887 chars, keywords 100 chars, promo 146 chars, support https://ontarioexterns.ca, marketing https://ontarioexterns.ca
  - Screenshots APP_IPHONE_67: 5, states COMPLETE (01-home.png, 02-posting-detail.png, 03-posting-detail-talent-pool.png, 04-saved-tracker.png, 05-practice-set.png)
- App Review details: **not set** (none)
- App price: customer price 0.0 in CAN
- App availability: 174 territories available, China mainland available: false, new territories: true
- IAP io.github.rajanchavada.externinsider.pass: **READY_TO_SUBMIT**, NON_CONSUMABLE, review note set
  - en-CA: "Extern Insider Pass" / "One-time pass for interview practice"
  - en-US: "Extern Insider Pass" / "One-time pass for interview practice"
  - Price: 9.99 in CAN
  - Review screenshot: SOURCE COMPLETE
  - Availability: 174 territories, includes CHN: false
- Build 1.0.0 (1): processing **VALID**, usesNonExemptEncryption false, uploaded 2026-12-03T11:45:23-08:00

## How it got there

- Copy: `ios/AppStore/metadata/metadata.json` (name, subtitle, keywords, promo text and the first 3 description paragraphs are the approved SEO brief text, addendum 1). Checked by `scripts/check-metadata.mjs`.
- Slides: `ios/AppStore/screenshots/6.9/` (5 PNGs, 1320x2868, no alpha). They are built from the real Debug captures in `screenshots/raw/` by `scripts/make-slides.mjs`.
- Upload: `scripts/upload.mjs`. You can run it again safely. It finds things before creating them.
- Primary locale changed from en-US to **en-CA**. The change only took effect after the en-CA localization had full text. en-US was kept with the same copy and screenshots.
- Build: Release archive with automatic signing and the API key, uploaded with `xcodebuild -exportArchive` (destination upload). Version 1.0.0, build 1. The archive was given `EI_SITE_URL=https://ontarioexterns.ca` on the command line, so the app reads the live feed. `EI_API_BASE_URL` is empty. Nothing in the repo or any xcconfig was changed.

## Still missing before submit

Owner steps in App Store Connect:

1. **Privacy policy URL.** https://ontarioexterns.ca/privacy returns 404. The repo page is a draft for a lawyer to review (O-008). Apple will not accept a submission without it. Set it in App Information for en-CA and en-US.
2. **App Privacy answers.** These can't be set through the API. Enter the answers in `metadata/app_privacy.md`: email address and purchase history, both for app functionality, both linked to the user, no tracking.
3. **App Review details.** The API needs a contact phone in `+1 ...` format, so nothing was saved here. Add your phone, then paste `metadata/review_notes.txt` into Notes. Sign-in is not required.
4. **Confirm export compliance.** Build 1 is attached to version 1.0. App Store Connect already shows `usesNonExemptEncryption: false`. Nobody answered this on purpose; it came from the upload. The app only uses HTTPS and Apple's own frameworks, so "No" looks right. Confirm it.
5. **Add the pass to the version.** In the version page, under In-App Purchases, select "Extern Insider Pass". A first in-app purchase must be submitted together with an app version.

Risks App Review may reject for (fix or accept before you submit):

6. **The pass has almost nothing to unlock in this build.** `shared/generated/questions-index.json` has 0 question sets. The interview guide and the resume and cover letter templates are not written (O-016). Only the Interview and Offer stages work. The approved promo text and description opening say the pass "unlocks interview practice questions and an interview guide". The paywall also lists all 4 benefits. App Review usually buys the item and checks. Publish at least one question set and the guide, or change the copy and the paywall benefits.
7. **Slides 2 and 5 show sample practice questions** from the Debug fixture, with SAMPLE tags. The Release build only shows these once real sets are published. Retake those two slides, or delete them, if that hasn't happened by submission.
8. **Sign-in shows "unavailable"** because `EI_API_BASE_URL` is empty. Reviewers may tap "Already bought on the web? Sign in" on the paywall and see a feature that doesn't work. Either connect the API before submitting or explain it in the review notes.
9. **The notification screen promises a daily 8 a.m. roundup** that nothing sends yet (O-014).
10. **The email form shows the postal address placeholder** "[postal address pending: street line needed, postal code L7A 5B1]" (O-001).

Smaller notes:

- The build uses the iOS 26.2 SDK. From April 2027, uploads must use the iOS 27 SDK.
- The slides show sample dates from this season (for example a closing date in December 2026). Retake them next season.
- The build is version 1.0.0 and the App Store version is 1.0. App Store Connect accepted it and attached the build.
