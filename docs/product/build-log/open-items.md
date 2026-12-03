# Open items for the owner

Every placeholder, stub, assumption and blocker from run `20261202-1617`. Newest notes are added under the matching item. Nothing here was decided for you.

## Needs the owner before launch

- **O-001. Postal street line (top item).** CASL needs a mailing address under every signup form and in every email. Only the postal code `L7A 5B1` was given. The code uses `POSTAL_ADDRESS = "[postal address pending: street line needed, postal code L7A 5B1]"` and `POSTAL_ADDRESS_PENDING = true`. A `main` build with signup on fails until this is filled in.
- **O-002. Tax position (GST/HST).** Not decided. Stripe Checkout is created without tax settings. Apple handles tax on its side.
- **O-003. Mail provider.** Not chosen. Only the `Mailer` interface, the templates and an in-memory fake exist. No email is sent.
- **O-004. Backend host.** The handlers target Cloudflare Pages Functions + D1. Nothing is provisioned. Plan cost and setup are yours.
- **O-005. Which hospitals' question sets go live, and which real sources may be named.** This build ships only a labelled sample fixture that is excluded from `main` builds.
- **O-006. Logo.** The logo embedded in the v3.1 screens says "Ontario Nursing Externships". The product is now "Extern Insider". Confirm or replace.
- **O-007. v3.1 design versus `docs/DESIGN.md` v0.3.** v0.3 forbids cards, pills and shadows. v3.1 uses rounded cards. The build follows v3.1 and `docs/DESIGN.md` becomes v0.4. Confirm.
- **O-008. Draft privacy and terms pages.** `/privacy` and `/terms` are stubs marked "DRAFT, owner and a lawyer must review".
- **O-009. May the weekly email mention the pass?** Not decided. The templates do not mention it.

- **O-011. Hospital data is out of date.** `data/hospitals.json` was last checked on 2026-11-23 (4 open entries on 2026-11-28). A plain local build and any `main` deploy fail the existing stale-data gate, at the base commit and at the head of this branch. This run did not edit hospital data and did not weaken the gate. Re-check per `REFRESH.md` before any deploy. Verification builds used preview mode, which only warns.
- **O-012. A code step before web checkout.** The flow diagram goes from the pass page straight to Stripe. This build asks for the 6-digit code first, so the pass lands on an address the buyer controls (D-011). If you prefer pay-first, the alternative is ELP Ready's "claim after paying" step.
- **O-013. Apple certificate revocation is not checked online** (D-018). Also: a reversed Apple refund and a won Stripe dispute do not restore the pass in code. You clear the row by hand with one SQL statement (D-021).
- **O-019. What "Delete my account and data" keeps.** The email, sessions and list subscription are removed. Purchase rows stay (ids and times) so a refund still works. Web purchase rows also keep a one-way keyed code made from the email, so the pass returns if the same email signs in again (D-023). Sandbox (test) Apple purchases can be linked on production so App Review works. Confirm both with your lawyer, or switch deletion to "gives up the web pass" (one line).
- **O-014. Remote push for new postings is not built.** The app asks for notification permission after the first save and schedules the day-before closing reminder on the device. The priming screen says "We check all 16 each morning and send one roundup at 8 a.m." Nothing sends that roundup yet. Before release, build the push sender or change the copy.
- **O-015. The "Your criteria" matcher is gone from the home page** because v3.1 does not draw it (D-013). The code and tests remain.
- **O-016. Three of the four pass benefits do not exist yet.** The screens list "The full extern interview guide", "Resume and cover letter templates" and "Tracker stages: interview, offer, notes" next to practice questions. This build makes the practice questions and the tracker stage chips. The guide and the templates are not written. Before selling, write them or remove the lines (they are in `shared/contract.json`, one place).
- **O-017. Screens the design implies but does not draw.** Built from the same components, without a golden image: hospitals list ("Which 16?"), practice questions index, unsubscribe page, email entry and code entry steps, delete-account confirm, the one-question practice view. Listed in `04-verification.md`.
- **O-018. Support for a wrong-address purchase, and for refunds on the web.** The web pass page says to email the contact address. There is no admin tool. Refunds are issued in the Stripe dashboard and the webhook does the rest.

## Not verified in this run

- **O-010. Real Stripe test mode.** No test secret key was in the environment. Stripe flows were tested against a local fake Stripe server only.

## Owner-only setup steps (never done by this run)

Listed in order in `docs/product/BUILD.md` and in `FINAL-REPORT.md`.

## Blockers and refused commands

- Shell loops, heredocs, variable assignments and inline `VAR=value command` prefixes are refused in this session. Not worked around. The same checks run as plain commands or as one Node script.
- The first session ended its turn while three implementers were running, and they were stopped. Their leftover files were read, checked and kept (decision D-025).
- Writing into `.claude/skills/` is refused. The verification skill is in `docs/product/verify-extern-insider/` (decision D-030). To install it: `git mv docs/product/verify-extern-insider .claude/skills/verify-extern-insider`.
- `xcrun simctl install` hangs on iOS 26.3 simulators on this Mac. Tried: the first simulator, a new one, the app copied to `/tmp`. Not solved. iOS 18.3 is used instead (decision D-027).
- Workers are not allowed to write report files. They report in their final message.
- The budget ran out before these steps: the skeptical review of the whole diff (`interrogate`), the wording pass (`unslop`), the fresh-agent test of the verification skill, app fix rounds 2 and 3, and the app checks listed as NOT VERIFIED in `04-verification.md`.

## Added after the build (2026-12-02)

- **O-020. The app does not match the design closely enough.** 0 of 28 app frames are within the pixel limit (16 review, 12 fail). All screens exist and open. They need two more fix rounds by eye. See `04-verification.md`.
- **O-021. App parts that are display only.** Alert toggles and hospital chips are not saved. The "Remind me" row does nothing. The day-before reminder is never scheduled. The "free interview guide" button and the privacy link open guessed addresses (the site plus `/guide` and `/privacy`). `/guide` does not exist.
- **O-022. App assumptions.** A posting is "new" for 7 days after first seen. The fake sign-in code in demo mode is `482915`. Three frames have no yellow button, like their drawings.
- **O-023. Server choices made by a worker.** A request with a foreign `Origin` and no bearer token gets 403. A 500 logs one line (method, path, error class). Apple certificate dates are checked against the server clock. The Apple marker ids checked are `1.2.840.113635.100.6.11.1` (leaf) and `1.2.840.113635.100.6.2.1` (intermediate). `APPLE_BUNDLE_ID`, `APPLE_APP_ID` and `APPLE_ENVIRONMENT` are listed in `.dev.vars.example` but the server reads the bundle id from the contract and does not read the other two yet.
- **O-024. No real mailer on Cloudflare.** The adapter uses `unconfiguredMailer`, which throws. Sign-in and signup answer 500 there until a provider is chosen (O-003).
- **O-025. Website pages built at a minimal level:** `/questions`, `/hospitals`, `/practice` (lists every question with a simple toggle), `/email/unsubscribe`, `/privacy`, `/terms`. The footer has two links the frames do not show (Guides, "What is an extern?"). On phones the nav sits in the footer.
- **O-026. Sample question sets.** The 9 free questions come from the frames. The 12 locked ones were written by the builder. Source links are placeholders. In a preview build on real data the sample set attaches to the real `sunnybrook` posting page, marked SAMPLE.
- **O-027. Real data has no times.** The frames show "last checked today at 7:42 a.m." and a first-seen date. `data/hospitals.json` has dates only. The build accepts optional fields (`checked_at`, `first_seen`, `unit`, `closes_at`, `hospital_short`), but the data does not have them yet. With today's data every closing date reads "Time not stated".
- **O-028. `shared/contract.json` was reformatted** by a worker, so its diff is larger than its real changes.
- **O-029. Left on the Mac, outside the repo:** the evidence folder, the tools folder `~/Documents/startup/ei-verify-tools`, and scratch folders `/tmp/ei-*` and `/private/tmp/claude-501/ei-dd-u4`.

## Placeholders, stubs and assumptions

(added as the build goes)
