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
  - **Fix round 3 (2026-12-02, commit `a02ac23`), amended, still open.** Re-read today and confirmed: LHSC, CHEO, SickKids, UHN, Osler (`last_verified` moved to 2026-12-02). Could not be read by an automated check, left at their real dates: Southlake and Women's College (job pages need JavaScript), North York General and Michael Garron x3 (Njoyn redirect loop and CAPTCHA), HHS (its Taleo board was not searched). `dataset_checked` stays 2026-11-23, so the plain build still fails the gate. **To unblock:** open those 7 pages in a normal browser, follow `REFRESH.md` steps 3 to 8, and re-check the 6 entries from Nov 28 too (they go stale on Dec 5).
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
  - **Fix round 3: amended, partly closed.** After two rounds, 13 of 28 frames are OK, 15 REVIEW, 0 FAIL. Each REVIEW frame has a stated cause in `FIX-ROUND-3-REPORT.md`. The main ones: the score's 10 px top shift moves the tab bar and bottom buttons 5 pt off; the sample data or the contract copy differs from the drawing; iOS wraps some lines one word earlier than Chrome. What is left for you is listed as O-033.
- **O-021. App parts that are display only.** Alert toggles and hospital chips are not saved. The "Remind me" row does nothing. The day-before reminder is never scheduled. The "free interview guide" button and the privacy link open guessed addresses (the site plus `/guide` and `/privacy`). `/guide` does not exist.
  - **Fix round 3 (`768ef3b`, `10cbb63`): mostly closed.** Saved on the phone: closing reminders, product news, daily or weekly timing, hospital chips. Saving a posting schedules the reminder for 9 a.m. Ontario time the day before it closes; removing it cancels it. "Remind me" schedules or cancels. The privacy links open the site's `/privacy` (a draft page, O-008) when the build has a site address. The guide button now says "Read the free guides" and opens `/guides`, which exists (2 guides). 4 unit tests. **Left:** the "+ 11 more" chip has no hospital list screen; until the student picks, the first 4 hospitals count as chosen (copied from the drawing, confirm or change); the daily/weekly choice and product news are saved but nothing sends a roundup yet (O-014).
- **O-022. App assumptions.** A posting is "new" for 7 days after first seen. The fake sign-in code in demo mode is `482915`. Three frames have no yellow button, like their drawings.
- **O-023. Server choices made by a worker.** A request with a foreign `Origin` and no bearer token gets 403. A 500 logs one line (method, path, error class). Apple certificate dates are checked against the server clock. The Apple marker ids checked are `1.2.840.113635.100.6.11.1` (leaf) and `1.2.840.113635.100.6.2.1` (intermediate). `APPLE_BUNDLE_ID`, `APPLE_APP_ID` and `APPLE_ENVIRONMENT` are listed in `.dev.vars.example` but the server reads the bundle id from the contract and does not read the other two yet.
- **O-024. No real mailer on Cloudflare.** The adapter uses `unconfiguredMailer`, which throws. Sign-in and signup answer 500 there until a provider is chosen (O-003).
- **O-025. Website pages built at a minimal level:** `/questions`, `/hospitals`, `/practice` (lists every question with a simple toggle), `/email/unsubscribe`, `/privacy`, `/terms`. The footer has two links the frames do not show (Guides, "What is an extern?"). On phones the nav sits in the footer.
- **O-026. Sample question sets.** The 9 free questions come from the frames. The 12 locked ones were written by the builder. Source links are placeholders. In a preview build on real data the sample set attaches to the real `sunnybrook` posting page, marked SAMPLE.
- **O-027. Real data has no times.** The frames show "last checked today at 7:42 a.m." and a first-seen date. `data/hospitals.json` has dates only. The build accepts optional fields (`checked_at`, `first_seen`, `unit`, `closes_at`, `hospital_short`), but the data does not have them yet. With today's data every closing date reads "Time not stated".
- **O-028. `shared/contract.json` was reformatted** by a worker, so its diff is larger than its real changes.
- **O-029. Left on the Mac, outside the repo:** the evidence folder, the tools folder `~/Documents/startup/ei-verify-tools`, and scratch folders `/tmp/ei-*` and `/private/tmp/claude-501/ei-dd-u4`.

## Added in fix round 3 (2026-12-02)

- **O-030. The app breaks at the largest text sizes on several screens.** Checked at Accessibility XXXL on all 28 frames (`a11y-fix3/` in the evidence folder). Fixed: home, home-stale and home-first-run no longer run off both screen edges, and tab labels stay readable. **Still broken:** saved-tracker titles wrap one letter at a time beside the badge column; the posting-detail header and the closed posting's title overlap or are cut; the questions screens cut the label box and some headers with "…"; questions-not-generated and practice-set still run past the screen edge; the paywall price wraps as "$9.9 / 9"; monogram initials show "…"; some sender lines are cut. Each needs a stacked layout at accessibility sizes (the pattern used in `PostingRow`).
- **O-031. VoiceOver order: tab bar and pinned bottom bars come first.** In the accessibility tree the tab bar (home, settings) and the pinned bottom bars (posting detail, paywall, questions) come before the scrolling page. A sort-priority fix had no effect and was taken out. The UI test `testVoiceOverOrderFollowsTheScreen` records this as an expected failure; it will fail once the order is fixed, and the expectation must then be removed. Check with VoiceOver on a real iPhone before release.
- **O-032. Review findings left for you.** `review-fix3.md`: R-2, R-3, R-6 to R-8 and R-10 are still deferred. R-4 (second payment refused or refund-flagged) and R-9 (test and live Stripe keys kept apart) are implemented on this branch. R-5 is documented: the owner still needs to set `EI_ENV=production` on Production and `EI_ENV=preview` on Preview, with separate D1 databases and secrets, before launch.
- **O-033. Design differences left on purpose or for you to decide.** The drawing's "HR" monogram (the shared rule makes "HRH", and a test pins the rule). The settings frame is captured with a pass while the drawing shows a student without one (the frame table was not changed). Copy that differs from the drawing: the priming preview ("4 open postings" versus the 2 new ones listed), the postal placeholder (O-001), "2 DAYS LEFT" versus "2 DAYS", the onboarding "ET" and its missing "Checked today" line. The demo build has no site address, so the "Privacy Policy" link the frames show is hidden in captures.
- **O-034. Screen code duplication from the fix workers.** Workers built local text helpers (`frameFont` in posting detail, `passText` in the pass screens, `FrameKit` in settings, a local row in alerts) where the shared ones had wrong defaults. Worth folding back into `Theme.swift`, `RowGroup.swift` and `Notice.swift` in one pass, then recapturing.

## Placeholders, stubs and assumptions

(added as the build goes)
