# iPhone app

## Sub-features

- Tracker: home (first run, normal, stale, empty), posting detail (vacancy, talent pool, closed), saved tracker, onboarding.
- Alerts: notification priming, email confirm, alert settings (on, off, denied).
- Practice questions: free sample, locked, not generated yet, full practice set.
- Pass: the pass screen in each store state, purchase success.
- Account: add email, sign-in code, settings (restore, delete account).

## How to get to it (user POV)

1. Open the app. The Openings tab lists postings.
2. Tap a posting. Its page shows the closing date, last-checked stamp and a free sample of questions.
3. Tap the locked questions to reach the pass screen. Buy uses Apple's sheet.
4. After buying, add an email to use the pass on the website too.
5. More tab: settings, restore purchases, delete account.

## Driving it with launch arguments and simctl

- Open any screen: `xcrun simctl launch <udid> io.github.rajanchavada.externinsider -EIScreen paywall -EIStore notPurchased -EIFeed v31 -EINow 2026-12-02T09:41:00-05:00 -EIReset`.
- `-EIScreen` takes a frame id without `screen-`. `-EIStore` takes `loading`, `unavailable`, `pending`, `notPurchased`, `purchased`, `restoreNone`, `restoreFound`, `refunded`. `-EIFeed` takes `v31`, `empty`, `stale`, `offline`. `-EIPush` takes `undetermined`, `allowed`, `denied`, `off`. `-EIAccount` takes `none`, `signedIn`, `signedInNoPass`, `linked`, `linkedElsewhere`.
- All frames at once: `node scripts/verify/capture-ios.mjs` (see `SKILL.md`).
- Every screen root has the accessibility identifier `screen-<frame id>`. UI tests wait for it.
- Tests: `xcodebuild ... -only-testing:ExternInsiderTests test` (rules) and `-only-testing:ExternInsiderUITests` (screens).
- Rules to check: one yellow button per screen at most, the price comes only from the store, Buy hidden until the price loads, the refund sentence from the contract, no text or link about paying on the web.

## Gotchas

- Launch arguments work in Debug builds only.
- `simctl launch` ignores the StoreKit file. Apple's real sheet (frame 31) can only be checked by running the scheme from Xcode. Until then that path is NOT VERIFIED.
- Use an iOS 18.3 simulator if installs hang on iOS 26.3.
- The fake sign-in code is `482915`.
- The simulator's status area is 5 pt taller than the drawing, so content sits 5 pt lower. `capture-ios.mjs --offset-y 10` shifts the screenshot before comparing. It does not fix the tab bar, which sits 5 pt higher.
