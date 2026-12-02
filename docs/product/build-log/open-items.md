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

## Placeholders, stubs and assumptions

(added as the build goes)
