# Review fix3: second-model review of feat/extern-insider-pass

- **Date:** 2026-12-02
- **Scope:** `git diff origin/main...HEAD`, in this order: money path, sign-in and email list, launch flags in the build, iOS StoreKit code.
- **Method:** the `interrogate` rule. A finding counts only when a run shows it. Each fix got a failing test first.
- **Result:** 1 bug fixed. 9 items deferred to the owner. 4 suspicions rejected. No bug found in the server money path.

## Findings

Severity: high (money or paid content lost or given away at scale), medium (a real user can hit it), low (rare, or config only).

### R-1. Full question sets stay on screen after the pass turns off (iOS)

- **Severity:** medium
- **Where:** `ios/ExternInsider/AppModel.swift:91` (`fullSet`)
- **What is wrong:** `fullSet(_:)` returned any set loaded earlier in the session. `loadFullSets` stops early when the pass is off, but it never clears the sets it loaded before.
- **Failure:** someone signs in on a friend's phone with a web pass, opens a practice set, then signs out (or deletes the account). The friend can still open every practice set and read all locked questions until the app is killed.
- **Outcome:** FIXED in `1f980c9`. `fullSet` now returns nil unless the pass is active. Test: `fullSetsAreHiddenOnceThePassIsOff` in `ios/ExternInsiderTests/AccessTests.swift`. It failed before the fix (the set was still returned after sign-out) and passes after. All 17 iOS unit tests pass.

### R-2. After an Apple refund, the app still shows the pass until the next launch (iOS)

- **Severity:** low
- **Where:** `ios/ExternInsider/AppModel.swift:70` and `ios/ExternInsider/Logic/Entitlement.swift:25`
- **What is wrong:** the server reply is cached in `AppModel.server`. For an app-only buyer, that reply says "active" because the phone sent its own Apple transaction. When Apple refunds during the session, StoreKit updates, but `refreshEntitlement` is not called again. The reducer then sees store "not owned, revoked" plus server "active" and returns `.active(.web)`.
- **Failure:** buyer gets an Apple refund while the app is open. The app keeps showing "pass active" (now labelled as a web pass) and keeps the full sets until it is restarted. The reducer half is pinned by the case "store ready, Apple purchase refunded, server active" in `shared/fixtures/pass-state.json`, which the passing test `passStateReducerMatchesItsFixture` runs.
- **Outcome:** DEFERRED. Not run on a device. Owner or iOS worker: call `refreshEntitlement()` when `pass.state` changes (for example from the `Transaction.updates` loop), or have `/api/entitlement` say whether the pass came only from the phone's transaction.

### R-3. A `main` build ships the pass price and pass copy in `assets/contract.js`

- **Severity:** low
- **Where:** `scripts/build-dist.mjs:126`
- **What is wrong:** `contract.js` is written for every build. It always includes `pass`, `auth`, `email`, `analytics` and all of `web` and `questions`, whatever the flags say.
- **Failure:** ran `node scripts/build-dist.mjs --allow-stale --out /tmp/ei-review-main` (mode main, all flags off). No HTML page mentions `/pass`, `/sign-in`, `/questions`, `/email` or `9.99`. But `assets/contract.js` contains "Extern Insider Pass", "CA$9.99", the Buy button text and the Stripe and sign-in copy. Anyone reading the live site's JS sees the unreleased product. No locked question text leaks.
- **Outcome:** DEFERRED. The fix needs a copy split the owner should choose: the tracker pages read `c.web` keys that sit next to pass keys in the same block. Suggested: build `contract.js` from the flags. Leave out `pass`, `auth` and `analytics` when `pass` is off, `email` when `signup` is off, keep only `questions.sampleTag` when `questions` is off, and move the pass, question and sign-in keys out of `web`.

### R-4. Web: "Nothing was charged" can show after a real payment, and a second payment is possible

- **Severity:** medium
- **Where:** `assets/pass.js:20` and `assets/pass.js:55`, `server/handlers/checkout.js:18`
- **What is wrong:** `/pass/active` waits 30 seconds for the webhook. If the webhook is late, it shows "still being confirmed ... Nothing is charged twice" and keeps the checkout marker. If the buyer then opens `/pass`, the marker makes it say "You left the checkout page. Nothing was charged." and logs `purchase_cancelled`. Buy is offered again. The server has no pending purchase to check, and the Stripe idempotency key only covers 10 minutes.
- **Failure:** Stripe retries our webhook after a database error (minutes to hours later). The buyer is told nothing was charged, presses Buy 15 minutes later and pays a second time.
- **Outcome:** DEFERRED. Not run: this is browser code and the repo has no DOM test setup. Suggested: on `/pass`, when the checkout marker is set, go to `/pass/active` instead of saying nothing was charged. Do not promise "Nothing is charged twice" unless the server can see an open or paid session for the account.

### R-5. Production may not be detected at run time unless `EI_ENV` is set

- **Severity:** medium (config)
- **Where:** `server/env.js:14`
- **What is wrong:** when `EI_ENV` is empty, the server falls back to `CF_PAGES_BRANCH`. Cloudflare documents that value as a build variable. I could not check offline whether Pages Functions see it at run time.
- **Failure:** probe run: with no `EI_ENV` and no branch, `readEnv` returns `preview`. So before launch the API is open in production (no 404). With a live Stripe key, every route answers 500, including both webhooks.
- **Outcome:** DEFERRED. Owner: set `EI_ENV=production` on the Production environment (BUILD.md step 14 already lists it) and `EI_ENV=preview` on Preview. Consider making an empty value fail closed.

### R-6. Turning the launch flag off also blocks refunds

- **Severity:** low
- **Where:** `server/env.js:24`
- **What is wrong:** with `EI_LAUNCH` off in production, every route answers 404, including `/api/stripe/webhook` and `/api/apple/notifications`.
- **Failure:** probe run: production with launch off gives 404 on the webhook route. If the owner pauses the site after launch, refunds and disputes sent during the pause are lost once Stripe (3 days) and Apple stop retrying. Those buyers keep the pass.
- **Outcome:** DEFERRED. Owner: let the two webhook routes through the launch gate, or never turn launch off after the first sale.

### R-7. Any TestFlight tester gets a free, lasting pass in production

- **Severity:** low (accepted in D-018)
- **Where:** `server/domain/appleEvents.js:17`
- **What is wrong:** Sandbox transactions unlock production, by design, so App Review can test. TestFlight purchases are free Sandbox purchases. A tester can also link it to an email and use it on the web.
- **Failure:** covered by the existing test "Sandbox purchases are accepted and kept apart from real ones by a prefix".
- **Outcome:** DEFERRED. Owner: before a public TestFlight link, decide whether to refuse Sandbox after App Review, and run `DELETE FROM entitlements WHERE external_id LIKE 'sandbox:%'` at launch. Note that deleting rows does not stop a phone that keeps sending its Sandbox transaction.

### R-8. Apple certificates are checked against today's date, not the signing date

- **Severity:** low
- **Where:** `server/ports/appleVerifier.js:64`
- **What is wrong:** Apple's own library, with online checks off, checks the chain at the transaction's `signedDate`. This verifier uses the current time. After Apple's signing certificate expires, an older signed transaction that a phone still holds is refused.
- **Failure:** existing test "an expired Apple certificate stops a transaction from opening anything" shows the refusal. A paying app user would see only the sample until StoreKit hands the app a freshly signed transaction.
- **Outcome:** DEFERRED. The current behaviour is intended by that test. Owner: decide which date to check. If `signedDate` is chosen, change the test with it.

### R-9. The Stripe webhook does not check `livemode`

- **Severity:** low (config)
- **Where:** `server/domain/stripeEvents.js:39`
- **What is wrong:** a test-mode event and a live event are treated the same. Production accepts a `sk_test_` key, and nothing stops Preview and Production from sharing the D1 database and `AUTH_SECRET`.
- **Failure:** if they are shared, a test-card purchase on a public preview URL becomes a real pass in production for that email.
- **Outcome:** DEFERRED. Owner: give Preview its own D1 database and its own `AUTH_SECRET`. Optional guard: in production, ignore events with `livemode: false`.

### R-10. A stranger can block someone's sign-in for a day

- **Severity:** low (design trade-off)
- **Where:** `server/handlers/auth.js:29`
- **What is wrong:** the per-email limits (3 per 15 minutes, 10 per day) count requests from anyone.
- **Failure:** 10 requests for a buyer's address use up that address's codes for the day. The buyer cannot sign in on a new device. Existing sessions keep working.
- **Outcome:** DEFERRED. Owner: accept it, or count the per-email limit per IP as well and keep a higher global cap.

### Rejected suspicions

| Id | Suspicion | Why it is not a bug |
|---|---|---|
| X-1 | The Stripe signing secret keeps its `whsec_` prefix in the HMAC key | Stripe signs with the whole secret string, prefix included. |
| X-2 | The Bearer exemption in the Origin check opens a cross-site request path | A browser cannot add an `Authorization` header cross-site without a preflight, and the API sends no CORS headers. A bearer request also ignores the cookie. |
| X-3 | `INSERT ... SELECT ... ON CONFLICT` in `verifyCode` can be misparsed by SQLite | The SELECT has a WHERE clause, which is what SQLite needs. The sign-in tests pass on real SQLite. |
| X-4 | A copied Apple transaction gives the pass to a second email | First owner wins and the second gets 409 (tested). Reads with only a transaction are limited to 60 per hour per purchase. This is the design in section 7.3. |

## Checked and found fine

- **Entitlement SQL.** GRANT and REVOKE each fill their columns once with `COALESCE`. DETACH frees Apple rows only. The existing test runs every order and repeat of grant and revoke on real SQLite and gets one identical row.
- **Stripe webhook.** HMAC over the raw body, 300 second window, constant-time compare, several `v1` values allowed. Receipt and grant or revoke in one transaction. Replays change nothing. Grants only to `client_reference_id` from our own checkout, with `metadata.app`, `mode: payment` and `paid`. Full refund and dispute revoke. Partial refund does not. A store error gives 500 so Stripe retries.
- **Apple.** Chain pinned to the Apple Root CA G3 bytes, exactly three certificates, the same marker OIDs Apple's library checks, ES256 over the signed text, nested transaction verified on its own. Bundle, product and environment checked. Sandbox ids prefixed. REFUND and REVOKE revoke even with no row. Linking is first owner wins, and a transaction that carries `revocationDate` records the refund.
- **Who holds the pass.** `resolveAccess` writes nothing. A revoked row or a transaction with `revocationDate` never unlocks. `getQuestions` answers 503 on any error and builds the sample by copying named fields only.
- **Checkout.** Needs a session, 409 when the pass is already on, idempotency key, card only, writes no entitlement.
- **Sign-in codes.** 6 digits with no modulo bias, stored as a keyed hash, 10 minute expiry. The try is counted before the compare in one statement, 5 tries max. The code is deleted in the same transaction that writes the session, so one code makes one session. Same reply for known and unknown emails. Session tokens stored as SHA-256. Cookie is HttpOnly, Secure, SameSite=Lax. POSTs with a foreign Origin get 403.
- **Email list (CASL).** Double opt-in. The consent record stores the server's own text and version, the form and the time, and no IP. A confirmed address is left alone on a new signup. Unsubscribe needs no sign-in, can be repeated, and clears the confirm token so old confirm links stop working. Deleting the account unsubscribes the address.
- **Launch flags.** A plain `main` build has no pass, questions, sign-in, email, privacy or terms page and none of their scripts (checked on a real build). Every built file is scanned for locked prompts. Sample sets ship only in previews. The seed SQL leaves out samples and drafts. A `main` launch build stops while the postal address is pending or the legal pages are drafts.
- **iOS StoreKit.** Only verified, unrevoked transactions count as owned. Transactions are finished. Sample sets and the fixture feed are copied into Debug builds only. Full sets come only from the API. The session token is in the Keychain, this device only. The API address must be https.
- **Secrets.** No key in the diff. `.env`, `.dev.vars`, `*.p8`, `*.pem` and `ios/Config.xcconfig` are git-ignored. Test keys are built at run time. The only committed Stripe id is the test price id, which is not a secret.

## Test runs

- `npm test` before and after: 267 tests, 266 pass, 1 fail. The failure ("the committed generated files are current") comes from another worker's uncommitted edit to `shared/fixtures/v31-feed.json`. It is not from this review.
- iOS unit tests after the fix: 17 of 17 pass.
