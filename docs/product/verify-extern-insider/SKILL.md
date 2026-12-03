---
name: verify-extern-insider
description: Verify the Extern Insider branch end to end. Runs the tests, builds the site in each mode, drives the website in Chrome against a local server with fakes, opens every app screen in a simulator, and compares all of it with the v3.1 design frames. Use for "verify the branch", "check the pass flow", "do the screens match", or before any release step.
---

# Verify Extern Insider

> **Not installed yet.** The build session was not allowed to write into `.claude/skills/`. To install: `git mv docs/product/verify-extern-insider .claude/skills/verify-extern-insider`.

Everything here runs on the Mac. Nothing is deployed, nothing is sent, no real payment is made.

**Never do these while verifying:** push, deploy, open a PR, run `wrangler`, touch App Store Connect, use a live Stripe key, send an email, or add `-allowProvisioningUpdates` to an `xcodebuild` command.

## Doctor (run first)

```
node -v                                   # 22.13 or newer (node:sqlite). 24 is what was used.
npm test                                  # must end with fail 0
node scripts/gen-shared.mjs --check       # generated files are current
xcrun simctl list runtimes                # need an iOS runtime where installs work (see Known limits)
node -e "import('./scripts/verify/_tools.mjs').then(m => console.log(m.TOOLS_DIR))"
```

- **Screenshot tools** (`playwright-core`, `pixelmatch`, `pngjs`) live outside the repo in `~/Documents/startup/ei-verify-tools`. Set `EI_VERIFY_TOOLS` to another folder if needed. Chrome must be installed.
- **Golden images:** if you do not have them, make them: `node scripts/verify/capture-reference.mjs --html <path to screens-v3.1.html> --out <evidence>/reference`.

## Launch

**Website with the real server code and fake payment, mail and Apple:**

```
node scripts/build-dist.mjs --preview --out /tmp/ei-dist
node scripts/dev-server.mjs --dist /tmp/ei-dist --port 8741 --seconds 600
```

- Opens at `http://127.0.0.1:8741`. Stops by itself. Ports 8741 to 8749.
- `GET /__dev/mail` lists the fake emails (sign-in code in `data.code`, confirmation link in `data.confirmUrl`).
- `POST /__dev/stripe-event` with `{"type":"charge.refunded"}` refunds the newest payment.
- The fake Stripe page has two links, `#pay` and `#cancel`.
- From a script: `import { startDevServer } from './scripts/dev-server.mjs'`, and `buildSite` from `tests/helpers/builds.mjs` for a build with fixed data and date.

**App in a simulator** (create your own simulator, do not reuse someone else's):

```
xcrun simctl create EI-Verify-1 "iPhone 16" com.apple.CoreSimulator.SimRuntime.iOS-18-3
xcodebuild -project ios/ExternInsider.xcodeproj -scheme ExternInsider \
  -destination 'platform=iOS Simulator,id=<udid>' -derivedDataPath <evidence>/DerivedData -quiet build
```

The app opens on any screen with launch arguments. The table is `scripts/verify/ios-frames.json`.

## Drive

| What | Command | Pass means |
|---|---|---|
| All web and server rules | `npm test` | fail 0 |
| Build modes | `buildSite({ mode })` for `preview`, `main`, `launch` | preview has pass, questions, sign-in, email pages. `main` has none. `launch` fails while the address is pending or legal pages are drafts |
| Web frames | `node scripts/verify/capture-web.mjs --out <evidence>/web --golden <evidence>/reference` | each frame `PIXEL_OK`. No page scrolls sideways at 1280, 980, 393 |
| App frames | `node scripts/verify/capture-ios.mjs --udid <udid> --app <evidence>/DerivedData/Build/Products/Debug-iphonesimulator/ExternInsider.app --out <evidence>/ios --golden <evidence>/reference` | each frame `PIXEL_OK` |
| App tests | `xcodebuild ... -only-testing:ExternInsiderTests test` then `-only-testing:ExternInsiderUITests` | `TEST SUCCEEDED` twice |
| Contrast | `node scripts/verify/contrast.mjs` | exit 0 |
| Secrets | `git grep -n -I -E 'sk_live_\|sk_test_\|whsec_\|PRIVATE KEY'` | only the pattern inside `tests/contract.test.mjs` |

- **Pixel limits are fixed** in `scripts/verify/diff.mjs` (0.15 OK, 0.30 REVIEW). Do not change them without a dated entry in `docs/product/build-log/decisions.md`.
- **After the score, look.** Open the screenshot next to the golden image for every frame that is not OK, and for a sample of those that are.
- **Flows to walk in a browser:** see `features/`. Also try to break them: wrong code, used code, Buy twice, no session, refund, unknown set id.

## Evidence

- Keep screenshots, diff images and logs **outside the repo**, in one folder per run.
- Every result line needs: PASS, ISSUES, BLOCKED or NOT VERIFIED, the commit SHA, and how it was checked.
- Write results to `docs/product/build-log/04-verification.md`.
- **StoreKit honesty:** never write PASS for the real purchase unless the real product loaded and Apple's sheet appeared. Otherwise write NOT VERIFIED with the manual Xcode steps.

## Cleanup

```
xcrun simctl shutdown <udid> && xcrun simctl delete <udid>     # only simulators you created
```

The dev server and the capture scripts close themselves. Delete `/tmp/ei-dist`.

## Helpers

| File | Use |
|---|---|
| `scripts/verify/capture-reference.mjs` | golden images from the design file |
| `scripts/verify/capture-web.mjs` | web frames, states, pixel scores, width sweep |
| `scripts/verify/capture-ios.mjs`, `ios-frames.json` | app frames by launch argument, pixel scores |
| `scripts/verify/diff.mjs` | compare two images |
| `scripts/verify/contrast.mjs` | contrast of every token pair |
| `scripts/dev-server.mjs` | local site and API with fakes |
| `tests/helpers/builds.mjs` | build the site into a temp folder in a chosen mode |

## Fan-out recipe

Split by surface so workers do not share a simulator or a port: app frames 01 to 14, app frames 22 to 36, web desktop frames, web phone frames and width sweep, web flows, app flows, lint and accessibility, build and tests. Each worker gets its own evidence folder, its own simulator or port, and reports PASS, ISSUES or BLOCKED with the SHA and the method. Cheap models are enough for capture and comparison.

## Known limits

- **iOS 26.3 simulators:** `simctl install` hung on this Mac on 2026-12-02, on new simulators too. iOS 18.3 worked. Give every `simctl install` and `xcodebuild test` a timeout.
- **App tests must not read files under `~/Documents`.** The simulator waits forever for a permission prompt. Fixtures are copied into the test bundle by a build phase.
- **Sample data has 5 hospitals.** The frames say 16. Counts differ on purpose.
- **Phone web frames** are one screen tall. Our captures are full pages, so only the shared top part is compared.
- **A plain `node scripts/build-dist.mjs`** fails when `data/hospitals.json` is more than 7 days old. Use `--preview` or `buildSite`.
- **Rate limits are real** in the dev server: 3 sign-in codes per email per 15 minutes.
- **The last run's results** are in `docs/product/build-log/04-verification.md`. At that time no app frame was `PIXEL_OK`.
