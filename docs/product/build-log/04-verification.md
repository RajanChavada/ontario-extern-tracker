# 04. Verification results

Checked at commit `3fbd191` on `feat/extern-insider-pass`, on 2026-12-02.

Evidence folder (outside the repo): `/Users/rajanchavada/Documents/startup/ei-build-evidence/run-20261202-1617`. Short names below: `REF` = `reference/`, `IOS` = `ios-final/`, `WEB` = `web-fix1/`.

## Summary

- **Website:** 8 of 13 frames are within the pixel limit. 5 are close but over it. The buy, signup and refund flows work in a real browser against the local server.
- **Server:** every rule in the test plan has a passing test (267 tests in `npm test`).
- **iPhone app:** all 28 screens are built and open. Unit tests (16) and UI tests (5) pass. **No app frame is within the pixel limit.** 16 need review and 12 fail. The app does not yet match the design closely enough.
- **Not done:** the independent review of the app screens, the skeptical review of the whole diff (`interrogate`), and several checks listed under "Not verified". The budget ran out.

## How frames were compared

- Golden images come from `screens-v3.1.html` (43 frames, captured before any code was written).
- The score is the share of 8 x 8 pixel blocks that differ. Limits were fixed before the first comparison (decision D-015): 0.15 or less is OK, 0.30 or less is REVIEW, above that is FAIL. They were not changed.
- Website: `node scripts/verify/capture-web.mjs`. Desktop at 1280 px wide, phone at 393 px wide, sample data that mirrors the frames.
- App: `node scripts/verify/capture-ios.mjs` on an iPhone 16 simulator with iOS 18.3 (decision D-027), fake store, sample feed, clock fixed at 2026-12-02 09:41.

## Frame table

Verdict: PASS = within the limit and the text was checked. ISSUES = over the limit or a known difference. NOT VERIFIED = could not be checked.

| # | Frame | Verdict | Score | Screenshot | Main difference |
|---|---|---|---|---|---|
| 01 | home-first-run | ISSUES | FAIL 0.33 | `IOS/screen-home-first-run.png` | spacing drift, 5 hospitals not 16 |
| 02 | onboarding | ISSUES | REVIEW 0.25 | `IOS/screen-onboarding.png` | not reviewed by eye |
| 03 | home | ISSUES | REVIEW 0.24 | `IOS/screen-home.png` | looks right by eye. Content sits 5 pt lower, tab bar 5 pt higher, text wraps differently |
| 04 | posting-detail | ISSUES | FAIL 0.31 | `IOS/screen-posting-detail.png` | "Remind me" row is display only. One link dropped |
| 05 | posting-detail-talent-pool | ISSUES | REVIEW 0.28 | `IOS/screen-posting-detail-talent-pool.png` | not reviewed by eye |
| 06 | posting-detail-closed | ISSUES | REVIEW 0.25 | `IOS/screen-posting-detail-closed.png` | not reviewed by eye |
| 07 | notification-priming | ISSUES | FAIL 0.33 | `IOS/screen-notification-priming.png` | back arrow where the frame has a close X. Text wraps differently |
| 08 | email-confirm | ISSUES | REVIEW 0.25 | `IOS/screen-email-confirm.png` | not reviewed by eye |
| 09 | alerts-settings | ISSUES | REVIEW 0.28 | `IOS/screen-alerts-settings.png` | hospital chips are display only. Toggles are not saved |
| 10 | alerts-settings-off | ISSUES | REVIEW 0.24 | `IOS/screen-alerts-settings-off.png` | same |
| 11 | alerts-settings-denied | ISSUES | REVIEW 0.24 | `IOS/screen-alerts-settings-denied.png` | same |
| 12 | home-stale | ISSUES | FAIL 0.37 | `IOS/screen-home-stale.png` | not reviewed by eye |
| 13 | home-empty | ISSUES | FAIL 0.33 | `IOS/screen-home-empty.png` | closed count differs from the frame |
| 14 | saved-tracker | ISSUES | FAIL 0.35 | `IOS/screen-saved-tracker.png` | stage chips and cards are rough copies |
| 15 | web-home | PASS | OK 0.09 | `WEB/screen-web-home.png` | 20 px taller |
| 16 | web-posting | PASS | OK 0.06 | `WEB/screen-web-posting.png` | none found |
| 17 | web-email-confirmed | ISSUES | REVIEW 0.16 | `WEB/screen-web-email-confirmed.png` | 133 px taller: longer address placeholder, two extra footer links |
| 18 | web-footer-casl | ISSUES | REVIEW 0.16 | `WEB/screen-web-footer-casl.png` | 85 px taller, same causes |
| 19 | web-mobile | PASS | OK 0.04 | `WEB/screen-web-mobile.png` | ours is the full page, the frame is one screen |
| 20 | web-mobile-posting | PASS | OK 0.06 | `WEB/screen-web-mobile-posting.png` | same |
| 21 | web-mobile-email-success | ISSUES | REVIEW 0.20 | `WEB/screen-web-mobile-email-success.png` | text now matches. Footer under the screen, longer address placeholder |
| 22 | questions-free-sample | ISSUES | REVIEW 0.24 | `IOS/screen-questions-free-sample.png` | not reviewed by eye |
| 23 | questions-locked | ISSUES | REVIEW 0.26 | `IOS/screen-questions-locked.png` | not reviewed by eye |
| 24 | questions-not-generated | ISSUES | REVIEW 0.30 | `IOS/screen-questions-not-generated.png` | not reviewed by eye |
| 25 | paywall | ISSUES | FAIL 0.30 | `IOS/screen-paywall.png` | navy price card is a rough copy |
| 26 | paywall-loading | ISSUES | REVIEW 0.24 | `IOS/screen-paywall-loading.png` | not reviewed by eye |
| 27 | paywall-unavailable | ISSUES | FAIL 0.36 | `IOS/screen-paywall-unavailable.png` | not reviewed by eye |
| 28 | paywall-pending | ISSUES | FAIL 0.35 | `IOS/screen-paywall-pending.png` | not reviewed by eye |
| 29 | paywall-restore-none | ISSUES | FAIL 0.32 | `IOS/screen-paywall-restore-none.png` | not reviewed by eye |
| 30 | paywall-restore-success | ISSUES | REVIEW 0.29 | `IOS/screen-paywall-restore-success.png` | button sits in the page, the frame pins it to the bottom |
| 31 | apple-purchase-sheet | NOT VERIFIED | none | none | Apple's own sheet. See "Not verified" |
| 32 | purchase-success | ISSUES | FAIL 0.34 | `IOS/screen-purchase-success.png` | button sits in the page, the frame pins it |
| 33 | practice-set | ISSUES | REVIEW 0.30 | `IOS/screen-practice-set.png` | exercise line has no "Exercise:" style |
| 34 | add-email | ISSUES | REVIEW 0.24 | `IOS/screen-add-email.png` | not reviewed by eye |
| 35 | sign-in-code | ISSUES | REVIEW 0.22 | `IOS/screen-sign-in-code.png` | not reviewed by eye |
| 36 | settings | ISSUES | REVIEW 0.23 | `IOS/screen-settings.png` | not reviewed by eye |
| 37 | web-hospital-questions | ISSUES | REVIEW 0.16 | `WEB/screen-web-hospital-questions.png` | text wraps on two lines where the frame has one |
| 38 | web-pass | PASS | OK 0.10 | `WEB/screen-web-pass.png` | 24 px taller |
| 39 | web-pass-checkout | PASS (redirect only) | none | none | Buy goes to the local fake Stripe page. Stripe's real page was not opened |
| 40 | web-pass-active | PASS | OK 0.09 | `WEB/screen-web-pass-active.png` | none found |
| 41 | web-practice-set | PASS | OK 0.14 | `WEB/screen-web-practice-set.png` | breadcrumb and last-checked line fixed in `859266c` |
| 42 | web-sign-in | PASS | OK 0.10 | `WEB/screen-web-sign-in.png` | 251 px taller |
| 43 | web-mobile-questions | ISSUES | REVIEW 0.20 | `WEB/screen-web-mobile-questions.png` | full page against one screen. Label and sources line fixed in `859266c` |

Totals: 9 PASS (8 web frames within the limit, plus the checkout redirect), 33 ISSUES (5 web, 28 app), 1 NOT VERIFIED.

**Why the app scores are high even where a screen looks right.** On the home screen the content starts 5 pt lower than in the drawing (the real iPhone status area is 59 pt, the drawing uses 54 pt) and the tab bar sits 5 pt higher. Spacing between elements drifts by 1 to 3 pt. A block comparison counts every shifted line of text. This explains part of the score, not all of it. The limits were not loosened. The app needs two more fix rounds, done by eye against each frame.

## Slices

The brief lists 13 slices. They were run by fewer workers (decision D-026). Each has its own result.

| Slice | Result | Checked at | How |
|---|---|---|---|
| A1 app frames 01 to 06 | ISSUES | `3fbd191` | capture and pixel score, UI tests. No independent review by eye |
| A2 app frames 07 to 14 | ISSUES | `3fbd191` | same |
| A3 app frames 22, 23, 24, 33, 36 | ISSUES | `3fbd191` | same |
| A4 app frames 25 to 30, 32, 34, 35 | ISSUES | `3fbd191` | same, each store state opened by launch argument |
| A5 frame 31, iPhone SE, iOS 18.3 | NOT VERIFIED (partly) | `3fbd191` | iOS 18.3: every capture and test ran on it. Frame 31 and iPhone SE: not checked |
| W1 web frames 15 to 18 | ISSUES | `133ca09`, scores again at `859266c` | independent worker: text, pixel score, one image pair by eye |
| W2 web frames 37 to 42 | ISSUES | same | same. 39 checked as a redirect |
| W3 web frames 19, 20, 21, 43 and width sweep | ISSUES (frames), PASS (sweep) | same | 26 pages at 1280, 980 and 393 px: none scrolls sideways. Home also holds at 320 px |
| F1 web flows a, c3, d | PASS | `133ca09` | independent worker, real Chrome against the local server |
| F2 app flows b, c1, c2, d | NOT VERIFIED | none | see below |
| X1 copy and honesty lint | PASS | `3fbd191` | `tests/honesty.test.mjs`, `tests/questions.test.mjs`, `HonestyTests.swift` |
| X2 accessibility | PASS (web, partial), NOT VERIFIED (app) | `133ca09` | see below |
| X3 build, tests, CSP, secrets | PASS | `3fbd191` | commands below |

### F1. Website flows (PASS)

- **(a) Signup:** form on the home page, "check your email" page, confirmation link read from the fake mailbox, "You're subscribed". Unsubscribe worked twice.
- **(c3) Buy on the web:** sign in with the emailed code, Buy opens the fake Stripe page, Pay returns to `/pass/active`, the practice page then shows all 12 questions. Cancel returns to `/pass` with no pass.
- **(d) Refund:** after a refund event the practice page shows 5 free questions and "7 locked", and `/pass/active` says no pass was found.
- **Tried to break it:** wrong code, a used code again (400), Buy pressed twice (one checkout request), `/pass/active` and the practice page with no session, an unknown set id, a bad confirmation token. With no session, 0 of the 7 locked questions appear in the page or in the `/api/questions` reply.
- **Found and fixed after this run (`859266c`):** signed out, Buy with an empty email field stayed on `/pass`. It now always goes to `/sign-in?next=/pass`. The header showed "Sign in" for a signed-in reader without a pass. It now shows "Sign out". The fixer proved both in a browser. The independent worker did not re-run them.

### F2. App flows (NOT VERIFIED end to end)

No one drove the app through first open, buy, add email, sign in on a second device, or refund as one journey. What is covered:

- The UI test `testThePassScreenInEachState` opens the pass screen in each fake store state and checks its text.
- The server side of linking an Apple purchase, signing in on another device and refunds is covered by `tests/server-apple.test.mjs` and `tests/server-entitlement.test.mjs`.

### X1. Copy and honesty (PASS)

- Forbidden wording (season pass, subscription offers, per month, renews, countdowns, buyer counts, testimonials, reviewed, verified, official questions, get you the job): checked on every built page and every Swift source file. 0 hits.
- Free sample rule: n = 3, 6, 9, 12 give 1, 2, 4, 5. All n from 0 to 200 match the shared fixture on the web and in the app.
- Refund sentence: equal to the one constant on `/pass` and `/pass/active`. No copy of it in Swift sources.
- The app has no text or link about a web checkout.
- No locked question text in any built file.

### X2. Accessibility

- **Contrast:** all 16 token pairs pass. Lowest text pair is 5.11:1 (needs 4.5:1). Red on paper is 3.99:1 and is used only for a border and a dot (needs 3:1).
- **Website (10 of 13 frame pages checked):** `header`, `main` and `footer` once each, one `h1`, every control has a name, every image has `alt`. Tab order on `/`, `/pass` and `/sign-in` is sensible and every focused control shows a 2 px outline. `prefers-reduced-motion` causes no errors. The footer links were not reached in the keyboard walk.
- **App: NOT VERIFIED at `3fbd191`.** Largest text size, 44 pt targets and VoiceOver order were not checked. Screens use text styles that follow the text-size setting, and shared buttons set a 44 pt minimum, but nobody measured. **Checked in fix round 3, see the last section.**

### X3. Build, tests, CSP, secrets (PASS)

| Check | Result |
|---|---|
| `npm test` | 267 pass, 0 fail, 0 skipped |
| `node scripts/check-data.mjs` | exit 0 |
| `node scripts/gen-shared.mjs --check` | exit 0 |
| Preview build | exit 0, 79 files, has pass, questions, sign-in and email pages |
| `main` build | exit 0, 45 files, none of those pages, feed present |
| `main` build with launch on | fails on purpose: postal address pending, legal pages are drafts |
| Plain build with today's real data | fails: "data last checked 2026-11-23". This check was there before the branch (open item O-011) |
| CSP | `tests/csp.test.mjs` pins the full string. Unchanged from `main` |
| App unit tests (`xcodebuild test`, iPhone 16, iOS 18.3) | 16 pass |
| App UI tests | 5 pass (20 frames opened by launch argument) |
| Secret scan (`sk_live_`, `sk_test_`, `whsec_`, private key headers) | no secret. One hit is a pattern inside a test that forbids them |

## Not verified, and why

1. **The real StoreKit purchase (frame 31).** Never write PASS for this until the real product loads and Apple's sheet appears. `simctl launch` ignores the StoreKit file, and the product does not exist in App Store Connect. To check by hand: open `ios/ExternInsider.xcodeproj` in Xcode, pick an iPhone simulator, run the `ExternInsider` scheme (it uses `ios/Products.storekit`), open a posting, open the pass screen, confirm the price reads CA$9.99 and the name reads "Extern Insider Pass", press Buy and confirm Apple's sheet appears, then test Restore and a refund from Xcode's StoreKit transaction manager.
2. **iOS 26.3.** App installs hang on every iOS 26.3 simulator on this Mac today, including a new one. All app checks ran on iOS 18.3.
3. **iOS 17.** No iOS 17 simulator is installed. The minimum version is set to 17.0 but was not run.
4. **iPhone SE size, largest text size, VoiceOver order, 44 pt targets in the app.**
5. **App flows end to end (F2).**
6. **Real Stripe test mode.** No Stripe key was available. Checkout ran against a local fake.
7. **A real Apple-signed transaction.** The verifier is tested on a throwaway certificate chain and on Apple's real root certificate.
8. **The Cloudflare adapter on Cloudflare.** `functions/api/[[path]].js` was tested with a stand-in database only. Nothing was deployed.
9. **Skeptical review of the whole diff (`interrogate`) and a wording pass (`unslop`).** Not run. Budget.
10. **Independent review by eye of 27 of the 28 app screens.** Only the home screen was looked at by the orchestrator.

## Fix rounds used

- Website: 1 round (`859266c`).
- App: 1 round, which changed one screen (`dd10597`). The cap is 3 per frame. The budget ended the loop, not the cap.
- App, fix round 3: 2 more rounds (round 1 by five screen workers, round 2 shared fixes). Per-frame results: `FIX-ROUND-3-REPORT.md`.

## Fix round 3 (2026-12-02, checked at `c5b1cc7` and `a02ac23`)

Evidence: `ios-fix3-r0/` (start, offset 10), `ios-fix3-r1/`, `ios-fix3-r2/` (final), `a11y-fix3/`. Scores use `--offset-y 10 --wait 5000` (decision D-032).

**App frames:** 13 OK, 15 REVIEW, 0 FAIL (at `3fbd191`: 0 OK, 16 REVIEW, 12 FAIL). Every final capture was checked for real content (dark-pixel share within 2 points of its drawing on all 28), since a blank launch screen can score about 0.18.

**App accessibility (iPhone 16, iOS 18.3)**

| Check | Result | How |
|---|---|---|
| 44 pt tap targets | PASS after 2 fixes. 92 buttons, switches and links on 8 screens measured, none under 44 pt. The email box now focuses from anywhere inside it (the text line itself is 22 pt). The alerts footer links were 18 pt tall, now 44. | UI test `testTapTargetsAreAtLeast44pt` |
| VoiceOver order | ISSUES (O-031). Top to bottom within the page on home, posting detail, paywall, questions and settings, but the tab bar and the pinned bottom bars come before the scrolling page in the tree. | UI test `testVoiceOverOrderFollowsTheScreen`, prints each order, expected failure |
| Largest text size (Accessibility XXXL), all 28 frames | ISSUES (O-030). Fixed: home screens ran off both edges, tab labels wrapped letter by letter. Still broken on saved tracker, posting detail headers, questions, practice set, not-generated and the paywall price card. | `capture-ios.mjs --extra "-UIPreferredContentSizeCategoryName UICTContentSizeCategoryAccessibilityXXXL"`, contact sheets read by eye: `a11y-fix3/sheets/` |

**Tests:** `npm test` 267 pass. iOS: 21 unit tests and 7 UI tests pass (`xcodebuild test`, iPhone 16, iOS 18.3).

**Plain `main` build:** fails only on the stale-data gate ("data last checked 2026-11-23"). 7 entries could not be re-read honestly (O-011). The gate was not changed.
