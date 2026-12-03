# Server: accounts, the pass, refunds, email list

## Sub-features

- Sign-in codes and sessions (`/api/auth/*`).
- The pass: `GET /api/entitlement`, `POST /api/checkout`, `POST /api/stripe/webhook`, `POST /api/apple/link`, `POST /api/apple/notifications`.
- Questions: `GET /api/questions`.
- Email list: `POST /api/signup`, `/api/signup/confirm`, `/api/unsubscribe`.
- Account deletion: `POST /api/account/delete`.

## How to get to it (user POV)

People never see the server. They see its effects: the pass turns on after paying, turns off after a refund, works on the phone and the website for the same email, and question text stays locked without a pass.

## Driving it with node:test

- `npm test` runs everything. Server files are `tests/server-*.test.mjs`. One file: `node --test tests/server-entitlement.test.mjs`.
- Tests use an in-memory database with the real migration (`server/migrations/0001_init.sql`), a fake mailer, a local fake Stripe, and a throwaway Apple certificate chain made at test time.
- By hand: start the dev server and use `curl` against `http://127.0.0.1:8741/api/...`.
- What must hold: every order of grant and refund ends in the same row. A refund before the purchase keeps the pass off. A replayed event does nothing. One Apple purchase belongs to one account. A live Stripe key outside production gives 500 on every route.

## Gotchas

- `node:sqlite` needs Node 22.13 or newer. Older Node skips the server tests with a message.
- Never write a real key into a test. Build test strings by joining parts so the secret scan stays clean.
- The Cloudflare adapter (`functions/api/[[path]].js`) has no real mailer yet. On Cloudflare, sign-in and signup fail until one is added.
- Nothing here was run on Cloudflare or against a real D1 database.
