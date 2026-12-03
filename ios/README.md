# Extern Insider for iPhone

A SwiftUI app. iPhone only, portrait, iOS 17.0 or later, Swift 6, no packages.

## Build and test on a simulator

Run these from the repo root. Replace `<udid>` with a simulator id from `xcrun simctl list devices`.

```sh
xcodebuild -project ios/ExternInsider.xcodeproj -scheme ExternInsider \
  -destination 'platform=iOS Simulator,id=<udid>' -derivedDataPath <folder> build

xcodebuild -project ios/ExternInsider.xcodeproj -scheme ExternInsider \
  -destination 'platform=iOS Simulator,id=<udid>' -derivedDataPath <folder> test
```

- Add `CODE_SIGNING_ALLOWED=NO` only if signing complains.
- Add `-only-testing:ExternInsiderTests` to run the unit tests alone.
- The output is long. Send it to a file and search the file for `error:` and `warning:`.

## Where the shared files come from

The app keeps no copy of shared data. Two build phases copy it in on every build.

| File in the app | Comes from | Notes |
|---|---|---|
| `contract.json` | `shared/contract.json` | Copy, ids, limits and design tokens. |
| `postings.json` | `shared/generated/postings.json` | The bundled feed. |
| `questions-index.json` | `shared/generated/questions-index.json` | Optional. Free sample of each published set. |
| `v31-feed.json` | `shared/fixtures/v31-feed.json` | Debug builds only. The sample feed from the mock-ups. |
| `samples/*.json` | `content/questions/sample/*.json` | Debug builds only. Sample question sets. |

The test bundle gets `shared/fixtures/free-sample.json`, `feed-rules.json`, `entitlement.json`, `pass-state.json` and `ios/Products.storekit`.

Any sentence that is in `shared/contract.json` is read from it. Do not retype it in Swift. Copy for one app screen lives under `app.<screen>` in the same file.

## Settings

`Config.example.xcconfig` holds two names. They are empty for Debug and `https://ontarioexterns.ca` for Release:

- `EI_SITE_URL`: the public website. Empty means the app uses its bundled feed.
- `EI_API_BASE_URL`: the origin that serves `/api`. Empty means no server calls.

A pass bought in the App Store always opens the practice sets and the interview guide bundled in the app (`shared/generated/pass-content.json`), with or without the server. Web sign-in, adding an email and email signup stay hidden until `auth.webAccountsOpen` is true in `shared/contract.json`.

To override them, copy the file to `Config.xcconfig` (git-ignored) and fill it in. Never put a secret in either file.

## Launch arguments (Debug builds only)

Each of the 29 app frames opens directly. `DemoLaunch.swift` reads these and swaps in fake services.

| Argument | Values | What it does |
|---|---|---|
| `-EIScreen` | a frame id without `screen-`, such as `home`, `paywall-pending`, `questions-locked` | Opens that frame. |
| `-EIStore` | `loading`, `unavailable`, `pending`, `notPurchased`, `purchased`, `restoreNone`, `restoreFound`, `refunded` | Fake store state. |
| `-EIFeed` | `v31`, `empty`, `stale`, `offline` | Fixture feed. `v31` mirrors the mock-ups. |
| `-EINow` | an ISO datetime, such as `2026-12-02T09:41:00-05:00` | Fixed clock. |
| `-EIPush` | `undetermined`, `allowed`, `denied`, `off` | Fake notification permission. |
| `-EIAccount` | `none`, `signedIn`, `signedInNoPass`, `linked`, `linkedElsewhere` | Fake account. |
| `-EIReset` | none | Clears saved data and the sign-in token first. |

Example:

```sh
xcrun simctl launch <udid> io.github.rajanchavada.externinsider \
  -EIScreen home -EIFeed v31 -EINow 2026-12-02T09:41:00-05:00 -EIReset
```

Every screen root has the accessibility identifier `screen-<frame id>`, so UI tests and screenshot scripts can wait for it. `apple-purchase-sheet` is Apple's own sheet and has no view.

## Purchases

The pass is one non-consumable product. On a simulator it runs through `Products.storekit` (set in the scheme's Run and Test actions) or the fake store. No real money and no Apple account are involved. The price shown is always the store's own display price.

## Owner-only steps

These need the owner's Apple account and are not part of any build or test here:

- Signing and provisioning.
- Registering the bundle id `io.github.rajanchavada.externinsider`.
- Everything in App Store Connect: the app record, the in-app purchase, TestFlight and review.
