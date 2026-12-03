# Fix round 3 report

Run on 2026-12-02, branch `feat/extern-insider-pass`, from `d74d34c`. Nothing was pushed, merged, deployed or sent.

## 1. Outcome

- **App frames:** 13 of 28 are now within the pixel limit, 15 are REVIEW, 0 FAIL. Before: 0 OK, 16 REVIEW, 12 FAIL. Every REVIEW frame has a stated cause below.
- **Display-only controls (O-021):** wired. Alert choices are saved, and the day-before reminder is scheduled on save and by "Remind me". 4 unit tests.
- **Second-model review:** 1 real bug found and fixed (full question sets stayed readable after the pass ended). 9 smaller items deferred to you, 4 suspicions rejected.
- **Accessibility:** 44 pt targets pass. VoiceOver order and the largest text sizes still have issues (O-030, O-031).
- **Merge gate:** the plain `main` build still fails the stale-data check. 7 hospital pages could not be re-read honestly. Section 7 lists them. The gate was not changed.

## 2. App frames

Score = share of 8 x 8 blocks that differ (0.15 or less OK, 0.30 or less REVIEW, above FAIL; limits unchanged). "Before" is `ios-final/` from the last run (no offset). "Start" is the same code recaptured with this round's options (`ios-fix3-r0/`, `--offset-y 10 --wait 5000`, decision D-032). Rounds 1 and 2 are `ios-fix3-r1/` and `ios-fix3-r2/` (final). Screenshots: before `ios-final/<file>`, after `ios-fix3-r2/<file>`, drawing `reference/<file>`, all under `/Users/rajanchavada/Documents/startup/ei-build-evidence/run-20261202-1617/`.

| # | Frame (`<file>` = `screen-<frame>.png`) | Before | Start | Round 1 | Final | Verdict | Notes on what is left |
|---|---|---|---|---|---|---|---|
| 01 | home-first-run | 0.326 | 0.319 | 0.225 | 0.224 | REVIEW | Email card 3 pt taller by the CSS rule; privacy link hidden (demo build has no site address); longer postal placeholder; tab bar shift |
| 02 | onboarding | 0.245 | 0.227 | 0.201 | 0.201 | REVIEW | iOS cannot set title lines closer than the font, so all below sits 4 pt low; "ET" in the sub line; "2 DAYS LEFT" vs "2 DAYS" |
| 03 | home | 0.243 | 0.245 | 0.220 | 0.218 | REVIEW | Cards 1 pt taller each (11 px by the last); "HRH" monogram by the shared rule; tab bar shift |
| 04 | posting-detail | 0.309 | 0.298 | 0.173 | 0.173 | REVIEW | Question breakdown wraps (iOS text about 2% wider); rows 1 to 2 pt taller each |
| 05 | posting-detail-talent-pool | 0.275 | 0.260 | 0.081 | 0.079 | OK | |
| 06 | posting-detail-closed | 0.251 | 0.226 | 0.113 | 0.093 | OK | |
| 07 | notification-priming | 0.331 | 0.360 | 0.287 | 0.288 | REVIEW | Preview copy names 4 open postings where the drawing lists the 2 new ones (contract copy); bottom shift; body wraps one word earlier |
| 08 | email-confirm | 0.255 | 0.254 | 0.107 | 0.107 | OK | |
| 09 | alerts-settings | 0.285 | 0.263 | 0.217 | 0.201 | REVIEW | Rows drift about 1 pt each; tab bar shift |
| 10 | alerts-settings-off | 0.241 | 0.196 | 0.117 | 0.117 | OK | |
| 11 | alerts-settings-denied | 0.241 | 0.254 | 0.094 | 0.064 | OK | |
| 12 | home-stale | 0.372 | 0.366 | 0.252 | 0.251 | REVIEW | Was showing the normal home screen before (launch bug fixed); card drift; the drawing omits the "Recently closed" link that home shows for the same data |
| 13 | home-empty | 0.329 | 0.308 | 0.071 | 0.071 | OK | Was a blank screen before (launch bug fixed) |
| 14 | saved-tracker | 0.348 | 0.341 | 0.205 | 0.204 | REVIEW | Tab bar shift; "HRH"; iOS wraps two titles one word earlier; cards 2 pt taller |
| 22 | questions-free-sample | 0.242 | 0.265 | 0.222 | 0.222 | REVIEW | The app shows the locked rows where the drawing leaves blank space; small per-line drift |
| 23 | questions-locked | 0.255 | 0.291 | 0.195 | 0.196 | REVIEW | Same drift; the locked route hides the free rows (existing behaviour) |
| 24 | questions-not-generated | 0.295 | 0.291 | 0.089 | 0.096 | OK | Button text changed to "Read the free guides" (D-035) |
| 25 | paywall | 0.305 | 0.306 | 0.150 | 0.151 | REVIEW | 0.001 over. On the device the Buy button is in the drawn place; the 10 px shift moves it |
| 26 | paywall-loading | 0.236 | 0.246 | 0.097 | 0.097 | OK | iOS spinner instead of the drawn ring |
| 27 | paywall-unavailable | 0.359 | 0.353 | 0.110 | 0.110 | OK | |
| 28 | paywall-pending | 0.351 | 0.339 | 0.144 | 0.145 | OK | |
| 29 | paywall-restore-none | 0.318 | 0.321 | 0.176 | 0.176 | REVIEW | Same bottom shift as paywall, on a yellow button |
| 30 | paywall-restore-success | 0.293 | 0.279 | 0.110 | 0.110 | OK | |
| 31 | apple-purchase-sheet | none | none | none | none | NOT VERIFIED | Apple's own sheet (see `04-verification.md`) |
| 32 | purchase-success | 0.345 | 0.343 | 0.124 | 0.124 | OK | |
| 33 | practice-set | 0.298 | 0.327 | 0.253 | 0.255 | REVIEW | The drawing shows 2 of the 12 cards; the app lists all 12 as the caption says |
| 34 | add-email | 0.243 | 0.275 | 0.197 | 0.198 | REVIEW | Body wraps to 4 lines (iOS text wider); longer postal placeholder |
| 35 | sign-in-code | 0.216 | 0.225 | 0.136 | 0.136 | OK | |
| 36 | settings | 0.226 | 0.216 | 0.180 | 0.180 | REVIEW | Captured with a pass; the drawing shows a student without one (frame table not changed) |

**Causes that touch many frames**

- **The 10 px shift.** The device's top safe area is 5 pt taller than the drawing's, so captures are shifted up 10 px before scoring. The tab bar and bottom buttons now sit exactly where drawn on the device, so after the shift they are 10 px off. This is counted, not corrected.
- **Text width and wrapping.** iOS draws the same font about 1 to 2% wider than Chrome, and avoids leaving one word alone on a last line. A few lines break one word earlier.
- **Data and copy.** Remaining differences in sample data or contract text are listed in O-033 for you to decide.

**How the rounds ran.** Shared fix first: text now follows the drawing's CSS line height (`a948553`). Round 1: five workers, one per screen group, each with its own simulator, rebuilt their screens from the drawing's markup values. Round 2: shared fixes from their reports (badge padding, email placeholder, sample data). A trial change to title line heights made 3 frames worse and was reverted (D-034). Every final capture was checked for real content, since a blank screen can still score about 0.18.

## 3. O-021 wiring

**Done (`768ef3b`, `10cbb63`)**

- Saved on the phone: closing reminders, product news, daily or weekly timing, hospital chips.
- Saving a posting schedules a local reminder at 9 a.m. Ontario time the day before it closes; removing it cancels it. Needs closing reminders on and iOS permission.
- Saying yes on the priming screen, or turning closing reminders back on, schedules one for every saved posting.
- The posting's "Remind me" switch schedules or cancels its reminder, and asks iOS first if it never asked.
- Privacy links open the site's `/privacy` page when the build has a site address. "Delete my data" opens Settings.
- The guide button opened `/guide`, which does not exist. It now says "Read the free guides" and opens `/guides`.
- Tests: `AlertsWiringTests` (4): choices survive a relaunch; the reminder date and time zone; no reminder without permission, past the day before, or for a talent pool; the closing-reminders switch covers every saved posting.

**Left**

- "+ 11 more" has no hospital list screen. Until the student picks, the first 4 hospitals count as chosen, copied from the drawing.
- Daily or weekly and product news are saved, but nothing sends a roundup (O-014).

## 4. Review findings (`review-fix3.md`)

| Id | Severity | Outcome | Summary |
|---|---|---|---|
| R-1 | medium | FIXED `1f980c9`, test `fullSetsAreHiddenOnceThePassIsOff` | The app kept serving full question sets after sign-out, account deletion or a refund, until it was closed |
| R-2 | low | DEFERRED | After an Apple refund mid-session, the app shows the pass until the next launch |
| R-3 | low | DEFERRED | A `main` build ships the pass name, price and buy text in `assets/contract.js`; no pages or locked questions leak |
| R-4 | medium | DEFERRED | If Stripe's webhook is late, `/pass` can say "Nothing was charged" after a payment, and a second payment is possible after 10 minutes |
| R-5 | medium (config) | DEFERRED | Without `EI_ENV`, production is treated as preview. Set `EI_ENV=production` |
| R-6 | low | DEFERRED | Turning the launch flag off also blocks refund webhooks |
| R-7 | low | DEFERRED | TestFlight sandbox purchases give a lasting pass in production (accepted in D-018) |
| R-8 | low | DEFERRED | Apple certificates are checked against today's date, not the signing date |
| R-9 | low (config) | DEFERRED | The Stripe webhook does not check test versus live mode; keep preview and production apart |
| R-10 | low | DEFERRED | 10 code requests from anyone use up an email's sign-in codes for a day |
| X-1 to X-4 | none | REJECTED | Checked and not bugs (details in the file) |

Checked and fine: grants and refunds are idempotent in any order, the Stripe signature and replay window, Apple's certificate chain, sign-in code limits, double opt-in and unsubscribe, launch flags on a real `main` build, StoreKit counting only verified, unrefunded purchases, no secrets in the diff.

## 5. Accessibility (iPhone 16, iOS 18.3)

| Check | Result |
|---|---|
| 44 pt tap targets | PASS. 92 controls on 8 screens, none under 44 pt after 2 fixes (the email box focuses from anywhere; the alerts footer links were 18 pt tall) |
| VoiceOver order | ISSUES (O-031). Pages read top to bottom, but the tab bar and pinned bottom bars come before the scrolling page in the tree. Recorded as an expected failure in the UI test |
| Largest text size, all 28 frames | ISSUES (O-030). Fixed: home screens ran past both screen edges; tab labels wrapped letter by letter. Still broken: saved tracker, posting detail headers, questions, practice set, not-generated, the paywall price card |

Captures and contact sheets: `a11y-fix3/` in the evidence folder.

## 6. Tests

| Suite | Before this round | Now |
|---|---|---|
| `npm test` | 267 pass | 267 pass, 0 fail |
| iOS unit tests | 16 | 21 pass (R-1 test, 4 wiring tests) |
| iOS UI tests | 5 | 7 pass (2 accessibility tests; the order test holds one expected failure) |

One test changed: `tests/honesty.test.mjs` now takes "the day of the last check" from the open entries, not from the newest date in the file. Same assertions (D-036).

## 7. Main build and data freshness (O-011)

- **Result: the plain `main` build fails only on the stale-data gate** ("data last checked 2026-11-23"). The gate and its 7-day limit are unchanged.
- **Re-read today and confirmed, `last_verified` moved to 2026-12-02 (`a02ac23`):** LHSC, CHEO, SickKids, UHN, Osler.
- **Blocking the gate (left at their real dates, as `REFRESH.md` requires):**
  - `southlake`, `wch`: job pages are JavaScript-only, so an automated read returns an empty page.
  - `nygh`, `mgh`, `mgh-help`, `mgh-hro`: Njoyn job pages, redirect loop and CAPTCHA.
  - `hhs`: its Taleo job board was not searched today.
- **To unblock the merge:** open those 7 pages in a normal browser and follow `REFRESH.md` steps 3 to 8. Also re-check the 6 entries from Nov 28; they go stale on Dec 5. Then `dataset_checked` can move and the plain build passes.

## 8. Commits (oldest first)

| Commit | What |
|---|---|
| `a948553` | Shared: CSS line height, tab bar, posting card, 16 hospitals in the sample feed, `bands.mjs` |
| `1f980c9` | Review R-1: full sets hidden once the pass is off |
| `a38cad1` | Review findings file |
| `df19591` | Round 1: home, onboarding, stale, empty |
| `4371e85` | Round 1: posting detail, saved tracker |
| `30c4c0b` | Round 1: priming, email confirm, alerts |
| `225a6d6` | Round 1: questions, practice set, add email, sign-in code, settings |
| `2e143fc` | Round 1: paywall states, purchase success |
| `fcbc948` | Round 2: badge padding, email placeholder, sample data |
| `768ef3b` | O-021 wiring and tests |
| `10cbb63` | Accessibility tests and 2 tap-target fixes |
| `c5b1cc7` | Largest text size: cards stay on screen, readable tab labels |
| `24941ab` | Honesty test day |
| `a02ac23` | Data: 5 entries re-checked |
| this commit | Build log and this report |

## 9. What needs you

1. **Re-check the 7 blocked hospital pages by hand** (section 7), then the plain build passes.
2. **Act on review items R-4, R-5 and R-9** before launch (`review-fix3.md`).
3. **Decide the copy and data differences** in O-033, and confirm the default hospital pick (O-021).
4. **Fix the largest-text layouts** (O-030) and **check VoiceOver on a real iPhone** (O-031).
5. Everything from `FINAL-REPORT.md` section 5 is still needed (App Store record, Stripe live account, Cloudflare setup, mail provider, postal address).

## 10. Notes

- Budget: about US$41 of US$50. Round 1's five workers cost about US$30, so round 2 was shared fixes only (D-034).
- Left on the Mac: new evidence folders (`ios-fix3-r0`, `-r1`, `-r2`, `scratch-fix3`, `a11y-fix3`) and build output under `ios/build/` (ignored by git). The five temporary simulators were deleted.
- Refused commands were not worked around: `cd` in a command, `;` chains, and an `ET_TODAY=` environment prefix.
