# 01. Reframe

Method: the `reframe` skill. I started from the repo files and the design package (four orientation briefs with file and line references, plus my own read of frames 15 and 16 in `screens-v3.1.html`), not from the one-line description.

The description given: "a static tracker website plus a native iOS app that share a postings feed and sell one lifetime non-consumable unlock of generated practice questions, with email accounts, a Canadian anti-spam list, and refunds from two payment platforms."

## Which problem is this

The description could name three problems.

| Candidate | The term that names it | The sign that tells it apart |
|---|---|---|
| A. A cross-platform entitlement service | entitlement | Two stores can each grant and revoke the same right, and a server must answer "does this person have the pass" the same way for both clients. |
| B. A content paywall | server-side gating | The hard part would be hiding content. Here that is one rule: locked text never leaves the server. |
| C. A data feed with two readers | data feed contract | The hard part would be the two clients disagreeing about a posting's status. The repo already has one tested status function to port. |

I picked A. The feed and the gate each reduce to one rule with one owner. The entitlement has two writers (Apple and Stripe), two readers (app and web), events that arrive late or twice, an account that may not exist yet when the purchase happens, and a refund that must reach both platforms. Most of the design risk is there. B and C still get their terms below because they shape real code.

## Terms, ranked by how much each changes what gets built

1. **Entitlement.** The record that a person has the right to the paid content, kept apart from the payment that created it. It names "one lifetime unlock". Apple uses it this way: `Transaction.currentEntitlements` is "a sequence of the latest transactions that entitle a customer to Apple In-App Purchases", and refunded or revoked products do not appear in it ([Apple, currentEntitlements](https://developer.apple.com/documentation/storekit/transaction/currententitlements)). It lets me ask for: one `entitlements` table keyed by `(source, externalId)`, and `hasPass(account)` as a pure function over its rows.

2. **Idempotent webhook.** A handler that leaves the same end state when the same event arrives twice. It names "refunds from two payment platforms". Stripe says endpoints "might occasionally receive the same event more than once" and to guard by "logging the event IDs you've processed", and that it "doesn't guarantee the delivery of events in the order that they're generated" ([Stripe, webhooks](https://docs.stripe.com/webhooks)). It lets me ask for: an event-id table, and grant and revoke written as upserts so a refund that arrives before the purchase still wins.

3. **JWS transaction verification.** Checking Apple's signature on a transaction before trusting it. It names the step that turns "the app says it bought the pass" into a fact the server can act on. Apple defines `JWSTransaction` as "transaction information signed by the App Store, in JSON Web Signature (JWS) Compact Serialization format" ([Apple, JWSTransaction](https://developer.apple.com/documentation/appstoreserverapi/jwstransaction)). It lets me ask for: an `AppleVerifier` port that validates the `x5c` certificate chain to a pinned root, with a test certificate authority injected in tests.

4. **Account linking.** Attaching a store purchase to an account in our own system. It names "email accounts" plus "one purchase unlocks both platforms". Apple's `appAccountToken` exists for this: it "sets a UUID to associate the purchase with an account in your system" ([Apple, appAccountToken](https://developer.apple.com/documentation/storekit/product/purchaseoption/appaccounttoken(_:))). This build links after the purchase by posting the signed transaction, because buying in the app needs no account. It lets me ask for: a `linkApplePurchase` handler with three outcomes (linked, already linked to this account, already linked to another email).

5. **Revocation.** Turning an entitlement off after a refund. Apple's server notifications have `REFUND` ("the App Store successfully refunded a transaction") and `REVOKE` (a Family Sharing purchase "is no longer available") ([Apple, notificationType](https://developer.apple.com/documentation/appstoreservernotifications/notificationtype)), and a transaction carries `revocationDate`, "the date that the App Store refunded or revoked the transaction" ([Apple, revocationDate](https://developer.apple.com/documentation/storekit/transaction/revocationdate)). It lets me ask for: `revokedAt` on the entitlement row, set from either platform, and a `refunded` state in the app.

6. **Restore.** Re-reading purchases from the store for a customer who already paid. Apple: `AppStore.sync()` "synchronizes your app's transaction information and subscription status with information from the App Store", and "call this function only in response to an explicit user action", such as a Restore Purchases button ([Apple, sync()](https://developer.apple.com/documentation/storekit/appstore/sync())). It lets me ask for: a Restore button on the pass screen and in Settings, with found and not-found states.

7. **Ports and adapters.** Business logic that talks to the outside only through small interfaces, so tests can replace the outside. It names "server handlers with nothing provisioned". Cockburn: an application should "equally be driven by users, programs, automated test or batch scripts, and … be developed and tested in isolation from its eventual run-time devices and databases" ([Cockburn, Hexagonal architecture](https://alistair.cockburn.us/hexagonal-architecture/)). It lets me ask for: handlers `(Request, Env, Ports) => Response` with `Store`, `Mailer`, `Clock`, `Random`, `Stripe` and `AppleVerifier` ports, an in-memory store for tests and a D1 adapter for later.

8. **Express consent with a record (CASL).** Canada's anti-spam law forbids a commercial electronic message unless "the person to whom the message is sent has consented to receiving it", and the message must identify the sender, give contact information and include "an unsubscribe mechanism" (section 6). Section 13 puts the burden on the sender: "a person who alleges that they have consent … has the onus of proving it" ([S.C. 2010, c. 23](https://laws-lois.justice.gc.ca/eng/acts/E-1.6/FullText.html)). It names "a Canadian anti-spam list". It lets me ask for: a consent record (time, exact text version, form used), a confirm step before anyone is subscribed, the sender block under every form, and a build that fails while the postal address is missing.

9. **Release toggle.** A flag that lets unfinished features sit in merged code turned off. Fowler: release toggles "allow incomplete and un-tested codepaths to be shipped to production as latent code which may never be turned on" ([Fowler, Feature toggles](https://martinfowler.com/articles/feature-toggles.html)). It names the rule that a merge must not launch payments. It lets me ask for: flags computed once in the build, off on `main` unless `EI_LAUNCH=1`, and a test that a `main` build has no pass UI.

10. **Contract test.** A test that two programs agree on the messages they exchange. Pact: contract tests "assert that inter-application messages conform to a shared understanding that is documented in a contract" ([Pact docs](https://docs.pact.io/)). It names "share a postings feed". It lets me ask for: shared fixture files that the JavaScript tests and the Swift tests both run, so the two clients cannot drift.

11. **Golden image and accessibility-tree assertion.** A stored reference screenshot that later runs are compared to, and a text snapshot of what assistive technology sees. Playwright: "on first execution, Playwright test will generate reference screenshots. Subsequent runs will compare against the reference" ([Playwright, visual comparisons](https://playwright.dev/docs/test-snapshots)), and "aria snapshots provide a YAML representation of the accessibility tree of a page" ([Playwright, aria snapshots](https://playwright.dev/docs/aria-snapshots)). It names "prove the code matches the v3.1 screens". It lets me ask for: one golden image per frame id, a pixel diff with a stated threshold, and a text check that runs first.

12. **Account enumeration.** Learning whether an email has an account from how the server answers. OWASP: "an application should respond (both HTTP and HTML) in a generic manner" ([OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)). It names a gap in "email accounts". It lets me ask for: the same reply from `requestCode` for every email, plus attempt limits.

Terms the brief expected that I kept without a citation, because I could not confirm a page that defines them the way this build uses them: **non-consumable** (Apple's page says only "a non-consumable Apple In-App Purchase"), **grandfathering** (here: sets added after purchase are included, which the entitlement model gives for free because it is not tied to a set), and **double opt-in** (here: the confirm step in term 8).

## Neighbouring fields that solved the same shape

**Software licence servers.** A licence key bought in one channel unlocks the product on several devices. What carries over: the licence is its own record, separate from the sale. Activation is a link between a licence and a seat. Revocation is a server fact that clients learn the next time they check. Where it breaks: Apple, not our server, is the authority for a purchase made in the app, and the app must work with no account. Terms that come back: activation, seat, revocation list.

**Double-entry bookkeeping.** Each payment event is recorded once and never edited. The balance is derived from the entries. What carries over: keep the raw event with its id, and derive `hasPass` from rows, so a replayed or late event cannot corrupt the answer. Where it breaks: we do not need amounts or a ledger that balances. A refund is a flag, not a negative entry. Terms that come back: append-only, derived state, reversal.

**News metered paywalls.** A reader sees part of the content free and the rest after paying. What carries over: the server decides what to send, so the locked part is never in the page. Where it breaks: news meters count articles per reader over time. Here the free count is a fixed function of the set size and is the same for everyone. Terms that come back: metering rule, server-side gating.

## What the description did not mention but should care about

- **The purchase can exist before the account.** An app buyer has no email. The server still has to serve that buyer the full sets, and a refund has to stick even if no one ever linked the purchase.
- **A refund can arrive before the purchase event.** ELP Ready loses that refund (its update matches no row). This build writes the revocation as an upsert.
- **Stripe's email is not a verified email.** The web flow signs the buyer in with a code before checkout and passes the account id as `client_reference_id`, so a typo in Stripe's form cannot give the pass to a stranger.
- **Account deletion** must free the Apple purchase for another email and still honour a later refund event.
- **The feed is frozen at build time but status depends on the reader's date.** Clients re-check freshness and closing dates on every view.
- **The site's own leak scan rejects any email address in the built output.** CASL requires the contact address under every form. The scan needs a narrow exception for that one address.
- **Three of the four pass benefits do not exist yet** (interview guide, resume and cover letter templates, tracker stages content). The screens list them. The owner must decide before launch. See `open-items.md`.
- **Tax, the postal address and the mail provider** are owner decisions that block launch but not the build.
- **Apple guideline 3.1.1.** The app never links to or mentions the web checkout. A test enforces it.

## The description, rewritten

Extern Insider is a static website and a native iOS app that read one build-time **postings feed** and apply the same tested **display rules** to it, proven by shared **contract fixtures**. They sell one **entitlement**, the Extern Insider Pass, with no end date. Apple grants it through a **non-consumable** in-app purchase and Stripe grants it through a one-time Checkout payment. A small set of server handlers behind **ports** owns the entitlement. They **verify Apple's signed transaction (JWS)**, **link** it to an email account that signs in with a 6-digit code, treat Stripe and App Store notifications as **idempotent webhooks**, and **revoke** the entitlement on a refund from either platform, so both clients lock again. The server **gates** practice questions: a fixed free-sample rule decides how many are public, and locked question text is sent only to a holder. A separate email list follows CASL: **express consent with a record**, a confirm step, the sender block on every form, and one-click unsubscribe. **Release toggles** keep all of it out of a `main` build until the owner launches. **Golden images** and **accessibility-tree checks** prove each of the 43 screens.
