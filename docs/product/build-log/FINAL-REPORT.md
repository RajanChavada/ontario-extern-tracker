# Final report: Extern Insider Pass build

Run `20261202-1617`, finished 2026-12-02. Nothing was pushed, deployed, merged or sent.

## 1. Outcome

- **Built and tested:** the restyled website with email signup, practice questions and the pass, plus the server behind them. 267 tests pass. 8 of 13 web frames are within the pixel limit and the buy, signup and refund flows work in a real browser against local fakes.
- **Built, not matching yet:** the iPhone app has all 28 screens, 16 unit tests and 5 UI tests passing, but 0 of 28 app frames are within the pixel limit (16 review, 12 fail).
- **Not done:** the skeptical review of the diff, the fresh-agent test of the verification skill, and several app checks. The US$150 budget ran out. Details in sections 3 and 6.

## 2. Branch and diff

- **Branch:** `feat/extern-insider-pass`, in `/Users/rajanchavada/Documents/startup/ontario-extern-tracker-feat-pass`.
- **Base:** `origin/main` at `30fd45a`. **Last code commit:** `3fbd191`. One docs commit follows it (this report).
- **`git diff --stat origin/main...HEAD` at `3fbd191`:** 193 files changed, 19,680 insertions, 596 deletions. 33 commits.
- **Identity:** every commit has author and committer `Rajan Chavada <77020385+RajanChavada@users.noreply.github.com>`. No commit uses a Jimmy-c2, Bree or employer identity. Checked with `git log --format='%an <%ae> | %cn <%ce>' origin/main..HEAD` (one distinct line).

Commits, oldest first:

| Area | Commits |
|---|---|
| Plan and architecture | `173a4fc` |
| Verify tools, contract, contrast | `d486897`, `c04ded6`, `d1c1e3e` |
| Shared rules and feed | `d7ef598`, `a1b3ec2` |
| Server | `f0234aa`, `0ad60d1`, `c0149ed`, `423a8f9`, `4f07de1` |
| Flags, question sets, build wiring | `307052e`, `9dac441`, `6b09c69` |
| Website | `4a8d376`, `a022586`, `9706c0f`, `859266c` |
| App | `c54fcc3`, `f39c1fa`, `ccccf56`, `19094fa`, `202337a`, `b7dd257`, `9170ba5`, `d598dce`, `1732632`, `dd10597` |
| Docs and logs | `3514a9f`, `abac904`, this commit |
| Capture tools and test fix | `133ca09`, `6d5576b`, `3fbd191` |

## 3. Verification

Full results, methods and screenshot paths: `04-verification.md`. Screenshots are in `/Users/rajanchavada/Documents/startup/ei-build-evidence/run-20261202-1617/` (`ios-final/<frame id>.png`, `web-fix1/<frame id>.png`, golden images in `reference/`).

**Frames** (score = share of differing blocks. 0.15 or less is OK, 0.30 or less is REVIEW, above is FAIL. Limits were never changed.)

| # | Frame | Result | # | Frame | Result |
|---|---|---|---|---|---|
| 01 | home-first-run | ISSUES, FAIL 0.33 | 23 | questions-locked | ISSUES, REVIEW 0.26 |
| 02 | onboarding | ISSUES, REVIEW 0.25 | 24 | questions-not-generated | ISSUES, REVIEW 0.30 |
| 03 | home | ISSUES, REVIEW 0.24 | 25 | paywall | ISSUES, FAIL 0.30 |
| 04 | posting-detail | ISSUES, FAIL 0.31 | 26 | paywall-loading | ISSUES, REVIEW 0.24 |
| 05 | posting-detail-talent-pool | ISSUES, REVIEW 0.28 | 27 | paywall-unavailable | ISSUES, FAIL 0.36 |
| 06 | posting-detail-closed | ISSUES, REVIEW 0.25 | 28 | paywall-pending | ISSUES, FAIL 0.35 |
| 07 | notification-priming | ISSUES, FAIL 0.33 | 29 | paywall-restore-none | ISSUES, FAIL 0.32 |
| 08 | email-confirm | ISSUES, REVIEW 0.25 | 30 | paywall-restore-success | ISSUES, REVIEW 0.29 |
| 09 | alerts-settings | ISSUES, REVIEW 0.28 | 31 | apple-purchase-sheet | NOT VERIFIED |
| 10 | alerts-settings-off | ISSUES, REVIEW 0.24 | 32 | purchase-success | ISSUES, FAIL 0.34 |
| 11 | alerts-settings-denied | ISSUES, REVIEW 0.24 | 33 | practice-set | ISSUES, REVIEW 0.30 |
| 12 | home-stale | ISSUES, FAIL 0.37 | 34 | add-email | ISSUES, REVIEW 0.24 |
| 13 | home-empty | ISSUES, FAIL 0.33 | 35 | sign-in-code | ISSUES, REVIEW 0.22 |
| 14 | saved-tracker | ISSUES, FAIL 0.35 | 36 | settings | ISSUES, REVIEW 0.23 |
| 15 | web-home | PASS, OK 0.09 | 37 | web-hospital-questions | ISSUES, REVIEW 0.16 |
| 16 | web-posting | PASS, OK 0.06 | 38 | web-pass | PASS, OK 0.10 |
| 17 | web-email-confirmed | ISSUES, REVIEW 0.16 | 39 | web-pass-checkout | PASS as a redirect to the fake page |
| 18 | web-footer-casl | ISSUES, REVIEW 0.16 | 40 | web-pass-active | PASS, OK 0.09 |
| 19 | web-mobile | PASS, OK 0.04 | 41 | web-practice-set | PASS, OK 0.14 |
| 20 | web-mobile-posting | PASS, OK 0.06 | 42 | web-sign-in | PASS, OK 0.10 |
| 21 | web-mobile-email-success | ISSUES, REVIEW 0.20 | 43 | web-mobile-questions | ISSUES, REVIEW 0.20 |
| 22 | questions-free-sample | ISSUES, REVIEW 0.24 | | | |

**Flows**

- **Website (PASS, independent check in real Chrome):** signup with confirmation and unsubscribe. Buy on the web: sign in by code, pay on the fake Stripe page, all 12 questions unlock. Refund: back to 5 free and 7 locked. With no session, no locked question text is in the page or the API reply.
- **App (NOT VERIFIED end to end):** each pass screen state opens through the fake store and shows its text (UI test). The server side of linking and refunds is tested.

**Accessibility and contrast**

- **Contrast:** 16 of 16 token pairs pass. Lowest text pair 5.11:1 (needs 4.5:1). Red is 3.99:1 on paper and is used only for a border and a dot (needs 3:1).
- **Website:** landmarks, one `h1`, named controls and `alt` text on 10 of 13 frame pages. Keyboard order and visible focus on 3 pages. No page scrolls sideways at 1280, 980 or 393 px (26 pages).
- **App:** NOT VERIFIED (largest text size, 44 pt targets, VoiceOver order).

**Build, tests, CSP**

- `npm test`: 267 pass, 0 fail (68 before the branch).
- Preview build: 79 files. `main` build: 45 files, no pass, questions, sign-in or email pages. `main` with launch on: fails on purpose (postal address pending, legal pages are drafts).
- A plain build with today's data fails on "data last checked 2026-11-23". That check existed before the branch and was not weakened.
- App: 16 unit tests and 5 UI tests pass on iPhone 16, iOS 18.3.
- Secret scan: clean.

**NOT VERIFIED, and why**

1. Apple's real purchase sheet and the real StoreKit product: no App Store Connect record, and `simctl` ignores the StoreKit file. Manual Xcode steps are in `04-verification.md`.
2. iOS 26.3: app installs hang on those simulators on this Mac. iOS 17: no simulator installed.
3. iPhone SE size, largest text size, VoiceOver order in the app.
4. App flows end to end.
5. Real Stripe test mode: no test key was available.
6. A real Apple-signed transaction, and the Cloudflare adapter on Cloudflare.
7. Review by eye of 27 of 28 app screens.

## 4. CSP changes

None. The string is the same as on `main`, and `tests/csp.test.mjs` pins it.

## 5. Steps that need the owner, in order

1. Register the bundle id `io.github.rajanchavada.externinsider` under team `2FA6733X3D`.
2. Create the App Store Connect app record. Put its id in `APPLE_APP_ID`.
3. Create the non-consumable in-app purchase `io.github.rajanchavada.externinsider.pass` at CA$9.99, with its localization and a review screenshot.
4. Set the App Store Server Notifications version 2 URL to `/api/apple/notifications`.
5. Add the privacy and support URLs.
6. Upload a TestFlight build, test a sandbox purchase and refund, submit.
7. Open a live Stripe account in your own name (the connected one, "Neurovn", is test-only). Create the live product and price.
8. Put the live secret key, webhook secret and price id into Cloudflare secrets. Create the webhook endpoint `/api/stripe/webhook`.
9. Turn on Cloudflare Pages Functions, create the D1 database, apply `server/migrations/0001_init.sql`, set `AUTH_SECRET`, `SITE_URL`, `EI_ENV`.
10. Choose a mail provider and write the real sender.

Full list with details: `docs/product/BUILD.md`.

## 6. Open items for the owner

Full list: `open-items.md`. The ones that block a launch or change what you get:

- **O-001. Postal address.** The street line is missing. A launch build fails until it is given.
- **O-020. The app does not match the design closely enough.** It needs two more fix rounds by eye.
- **O-008. Privacy and terms are drafts.** A lawyer must review them.
- **O-005 and O-026. Only sample question sets exist.** 12 of the 21 sample questions were written by the builder.
- **O-016. Three of the four pass benefits do not exist** (interview guide, resume and cover letter templates).
- **O-021. Some app controls do nothing yet** (alert toggles, "Remind me", the interview guide button).
- **O-024 and O-003. No mail provider.** Sign-in and signup cannot send on Cloudflare.
- **O-027. Real data has no times or first-seen dates.** The frames show both.
- **O-011. Hospital data is 9 days old.** A plain build fails until it is refreshed.
- **O-002. Sales tax** is not decided. **O-006. The logo** should be confirmed.
- **The verification skill is not installed.** Run `git mv docs/product/verify-extern-insider .claude/skills/verify-extern-insider`.

## 7. What I did not do, by rule

- No push, deploy, merge, PR or tag. No `gh`, no `wrangler`, no TestFlight, no archive, no device build.
- No App Store Connect change. One read-only check at the start (`asc-readonly.md`): the app is not registered.
- No live key, no real payment, no Stripe object. No test key was present, so Stripe ran against a local fake.
- No email or message sent. All mail went to an in-memory fake.
- No secret in any file. No `.env`, `.dev.vars`, `.p8` or `.pem` was read.
- No change outside this worktree. The owner's checkout and other sessions were not touched.
- Refused commands were not worked around: writing into `.claude/skills/`, shell loops and redirects, report files from workers.

## 8. How to review

1. `git log --oneline origin/main..HEAD` and `git diff --stat origin/main...HEAD`.
2. Read `03-architecture.md` (the design), then `decisions.md` (31 decisions) and `open-items.md`.
3. Run `npm test`.
4. Run the site: `node scripts/build-dist.mjs --preview --out dist && node scripts/dev-server.mjs --dist dist --port 8741 --seconds 600`, open `http://127.0.0.1:8741`, and walk signup and buy. Codes and links are at `/__dev/mail`.
5. Open `ios/ExternInsider.xcodeproj` in Xcode, pick an iOS 18 iPhone simulator, run. Then compare the screenshots in the evidence folder `ios-final/` with `reference/`.
6. Read the money path first: `server/domain/entitlement.js`, `server/handlers/stripeWebhook.js`, `server/handlers/apple.js`, `tests/server-entitlement.test.mjs`.

## Attention

- **Nothing in this branch was reviewed by a second model.** The planned skeptical review did not run.
- **The app screens were written by the cheaper model** (`sonnet`) under budget pressure, and only the home screen was looked at by the orchestrator. Treat the app as a first draft.
- **Two sessions.** The first ended early and stopped three workers. A network drop then cut three more. Their files were read, checked and kept (decision D-025).
- **Left on the Mac:** the evidence folder, the tools folder, scratch folders in `/tmp`. Simulators created by the run were deleted.
