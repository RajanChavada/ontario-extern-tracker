# Extern Insider Pass: how to build, run and launch

This branch (`feat/extern-insider-pass`) adds email signup, practice questions, the Extern Insider Pass, a small server and a native iPhone app. Nothing is deployed. Nothing is live. No real payment or email has been sent.

## What is real and what is fake

| Piece | State |
|---|---|
| Website pages | Real. Built by `scripts/build-dist.mjs`. |
| Server handlers | Real code, tested on an in-memory database. Not deployed. No database has been created. |
| Stripe | Fake only. A local page stands in for Stripe Checkout. No Stripe key was used. |
| Apple purchase | The app uses a StoreKit configuration file and a fake store. No App Store Connect record exists. |
| Email | Fake only. Messages are kept in memory. No provider is chosen. |
| Practice questions | Two sample sets, marked SAMPLE. They never go into a `main` build. |

## Run it on your Mac

```
npm test                                             # all website, server and rule tests
node scripts/check-data.mjs                          # what each posting shows today
node scripts/build-dist.mjs --preview --out dist     # preview build: pass, questions and signup turned on
node scripts/dev-server.mjs --dist dist --port 8741 --seconds 600
```

- **Open** `http://127.0.0.1:8741`. The server stops by itself after the number of seconds you give.
- **Sign-in codes and confirmation links** are not emailed. Read them at `http://127.0.0.1:8741/__dev/mail`.
- **Paying** opens a page titled "Fake Stripe test page". "Pay" turns the pass on. "Cancel" goes back.
- **A plain build** (`node scripts/build-dist.mjs`) is a `main` build. Today it stops with "data last checked 2026-11-23". That check was already there. Refresh `data/hospitals.json` first (see `REFRESH.md`).

The iPhone app: see `ios/README.md`. Simulator only.

## Build modes and release switches

| Build | Pass, questions, signup |
|---|---|
| Cloudflare preview branch, or `--preview` | on |
| `main` (and any plain local build) | off |
| `main` with `EI_LAUNCH=1` | on, but the build fails until the items below are done |

A `main` build with `EI_LAUNCH=1` fails on purpose while any of these is true:

1. The postal address still says "pending". CASL needs a real mailing address in every email. Add the street line in `shared/contract.json` (`address.postal`) and set `address.pending` to `false`.
2. The privacy and terms pages are still drafts (`legal.draft` is `true`).
3. A question set marked `sample` would be included.

## Steps only the owner can do

In this order. None of them was done by the build.

### Apple

1. **Register the bundle id** `io.github.rajanchavada.externinsider` under team `2FA6733X3D`.
2. **Create the app record** in App Store Connect. Put its numeric id in the server setting `APPLE_APP_ID`.
3. **Create the in-app purchase:** non-consumable, product id `io.github.rajanchavada.externinsider.pass`, price CA$9.99, name "Extern Insider Pass", with its localization and a review screenshot.
4. **Set the App Store Server Notifications (version 2) URL** to `https://ontarioexterns.ca/api/apple/notifications`, for both Production and Sandbox.
5. **Add the privacy policy URL and the support URL** (`/privacy`, and a support contact).
6. **Upload a TestFlight build, test a real sandbox purchase and a refund, then submit for review.**

### Stripe

7. **Open a live Stripe account in your own name.** The connected account ("Neurovn") is test-only.
8. **Create the live product and a one-time CA$9.99 price.**
9. **Create the webhook endpoint** `https://ontarioexterns.ca/api/stripe/webhook` for `checkout.session.completed`, `charge.refunded` and `charge.dispute.created`.
10. **Put the live secret key, the webhook secret and the price id into Cloudflare secrets** (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID`). Never into a file.
11. **Decide how sales tax is handled** (open item O-002).

### Cloudflare

12. **Turn on Pages Functions** for the project and **create a D1 database**. Bind it as `DB`.
13. **Apply** every file in `server/migrations/` in name order (`0001_init.sql`, then `0002_checkouts.sql`).
14. **Set the settings** listed in `.dev.vars.example`: `SITE_URL`, `AUTH_SECRET` (a long random value), and `EI_LAUNCH=1` only when ready. On Production set `EI_ENV=production` (R-5: do not rely on the branch name at run time). On Preview set `EI_ENV=preview`. Give Preview its own D1 database, `AUTH_SECRET`, and Stripe test keys, and Production its own database, secret, and live Stripe keys.
15. **Load the question sets** with the SQL that `node scripts/seed-questions.mjs` prints.

### Email

16. **Choose a mail provider** and write the real sender behind the `Mailer` port. Until then sign-in codes and confirmation emails cannot be sent, and those requests fail on the server.
17. **Give the street line of the mailing address** (see "Build modes" above).

### Content and legal

18. **Have a lawyer review** `/privacy` and `/terms`, then set `legal.draft` to `false`.
19. **Decide which question sets go live.** Only sample sets exist.
20. **Confirm the logo** (open item O-006).

## Where things are

- `shared/contract.json`: every price, product id, sentence and colour that the website, the server and the app share.
- `server/`: handlers and rules. `functions/api/[[path]].js`: the Cloudflare adapter.
- `ios/`: the iPhone app.
- `scripts/verify/`: screenshot, comparison and contrast tools.
- `docs/product/build-log/`: decisions, open items, progress and verification results.
