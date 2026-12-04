# Email setup (owner checklist)

This turns on real email for Extern Insider. Today nothing is sent: until you finish these steps, sign-in and signup answer "we could not send the email" and the weekly roundup does not run.

You will set up two things:

- **The website's email** (sign-in codes, signup confirmation, welcome). It runs inside the Cloudflare Pages project.
- **The weekly roundup.** It runs as a separate Cloudflare Worker in `workers/roundup/`, because Pages Functions cannot run on a schedule (they have no Cron Triggers).

Rules for every step:

- Never paste an API key or secret into a chat, a ticket, an email or a file in git. Type it only into the Cloudflare dashboard or into the terminal prompt that asks for it.
- Commands starting with `npx wrangler` run in a terminal, in this repository's folder. The first time, run `npx wrangler login` to connect Wrangler to your Cloudflare account.

## (a) Create a Resend account

Resend is the service that actually delivers the email.

- [ ] Go to resend.com and sign up with an email you check often. Turn on two-factor sign-in.

## (b) Add and verify the domain in Resend

This proves to Gmail, Outlook and others that Resend may send mail for ontarioexterns.ca, so it lands in the inbox and not in spam.

- [ ] In Resend, open **Domains**, then **Add Domain**, and enter `ontarioexterns.ca`.
- [ ] Resend shows a list of DNS records. Copy each one exactly from Resend's screen. Do not type values from memory or from this document. Usually they are:
  - an **MX** record and a **TXT** record (SPF) on a `send` subdomain, for bounces;
  - a **TXT** record named like `resend._domainkey` (DKIM), the signature that proves the mail is yours. Some setups use **CNAME** records for DKIM instead.
- [ ] In Cloudflare, open **Websites**, then `ontarioexterns.ca`, then **DNS**, then **Records**. Add each record with the exact type, name and value from Resend.
- [ ] If Cloudflare shows a cloud icon on a record, set it to **DNS only** (grey cloud). Email records must never be proxied (orange cloud).
- [ ] Add one more record yourself, for DMARC (it tells inboxes what to do with mail that fails the checks):
  - Type `TXT`, name `_dmarc`, value `v=DMARC1; p=none; rua=mailto:<an address you read>`.
  - `p=none` only watches and reports. It never blocks mail. Leave it that way for the first months.
  - Reports sent to an address on another domain (like a Gmail address) are often dropped by the reporters. If you want the reports, use an address at ontarioexterns.ca (for example with Cloudflare Email Routing forwarding `dmarc@ontarioexterns.ca` to your inbox).
- [ ] Back in Resend, press **Verify**. DNS can take from a few minutes to a few hours. Wait until the domain shows **Verified**.

## (c) Choose the "from" address

- [ ] Use `alerts@ontarioexterns.ca`. This is already the default, so you only need `MAIL_FROM` if you want something else.
- [ ] The mailbox does not need to exist. Replies go to the reply-to address, which defaults to the contact email in `shared/contract.json` (`brand.contactEmail`). To change it, set `MAIL_REPLY_TO`.
- [ ] If you change it, the format is `Extern Insider <name@ontarioexterns.ca>`, and the domain must be the one verified in (b).

## (d) Create a sending-only API key and store it as a secret

The key lets the site and the Worker ask Resend to send. A sending-only key cannot read your contacts or change your account if it ever leaks.

- [ ] In Resend, open **API Keys**, then **Create API Key**. Name it `extern-insider-production`. Permission: **Sending access**. Domain: `ontarioexterns.ca`.
- [ ] Resend shows the key once. Keep that window open for the next two steps. Do not save it in a file in this repository.
- [ ] **Pages project.** In Cloudflare, open **Workers & Pages**, then your Pages project (docs/DEPLOY.md calls it `ontario-extern-tracker`; use the exact name shown in your dashboard). Open **Settings**, then **Variables and Secrets**, in the **Production** environment. Add `RESEND_API_KEY`, type **Secret**, and paste the key there.
  - Or in a terminal: `npx wrangler pages secret put RESEND_API_KEY --project-name <your Pages project name>`, then paste the key when it asks.
- [ ] **Roundup Worker.** After the Worker exists (step f), run in a terminal from `workers/roundup/`: `npx wrangler secret put RESEND_API_KEY`, then paste the key when it asks.
- [ ] Close the Resend window. If you lose the key, delete it in Resend and make a new one. Never reuse an old one from a chat or a note.

## (e) Give a real postal mailing address (CASL)

Canada's anti-spam law (CASL) requires every list email to show a mailing address that works for at least 60 days after the email is sent. A PO box or a mailbox service address is commonly used instead of a home address; confirm with your lawyer.

- [ ] **Pages project**, Production environment, **Variables and Secrets**: add `MAILING_ADDRESS`, type **Text**, with the full address, street line and postal code included.
- [ ] **Roundup Worker**: put the same address in `workers/roundup/wrangler.toml` under `[vars]`, as `MAILING_ADDRESS = "..."`. It is not a secret: it is printed in every email.
- [ ] **Contract**: replace the placeholder in `shared/contract.json` (`address.postal`) with the same address and set `address.pending` to `false`. While it is still pending, a `main` build with the **`signup`** launch flag on fails on purpose (see `releaseProblems` in `scripts/flags.mjs`), so the signup forms cannot launch with the placeholder.
- [ ] After changing Pages variables, redeploy (Deployments, then the latest one, then **Retry deployment**). Variables only apply to new deployments.

What happens if you skip this: the sign-in code still sends (it is not list mail), but the signup confirmation, the welcome and the roundup refuse to send and log `mailing_address_missing`. The roundup Worker stops with "MAILING_ADDRESS is not set or is still the placeholder (CASL)".

## (f) Database, migrations and the roundup Worker

The Worker reads the subscriber list from the same D1 database the website uses, so both must point at the production database.

- [ ] Find the production database. In Cloudflare, open **Storage & Databases**, then **D1**. If none exists yet, create one: `npx wrangler d1 create extern-insider`.
- [ ] Bind it to the Pages project if it is not bound yet: Pages project, **Settings**, **Bindings**, **Add**, **D1 database**, variable name `DB`, the production database. (Preview keeps its own database, as docs/DEPLOY.md says.)
- [ ] Open `workers/roundup/wrangler.toml`. Set `database_name` to the database's name and `database_id` to its ID (shown on the database's page in the dashboard, or by `npx wrangler d1 list`). Replace `REPLACE_WITH_YOUR_D1_DATABASE_ID`.
- [ ] Apply the table changes. From `workers/roundup/`, run `npx wrangler d1 migrations list <database name> --remote` to see what is missing, then `npx wrangler d1 migrations apply <database name> --remote`.
  - If the list shows `0001_init.sql` as missing but the site already works, the first tables were made by hand. Then apply only the new file: `npx wrangler d1 execute <database name> --remote --file ../../server/migrations/0003_roundup.sql`.
  - `0004_follows.sql` adds the table for following a hospital (section i). It is safe to apply now with the feature off, and safe to apply twice.
- [ ] Deploy the Worker: from `workers/roundup/`, run `npx wrangler deploy`.
- [ ] Add the Worker's two secrets, from `workers/roundup/`:
  - `npx wrangler secret put RESEND_API_KEY` (step d);
  - `npx wrangler secret put AUTH_SECRET`: the **same value** as the Pages project's production `AUTH_SECRET`. The unsubscribe links in the roundup are signed with it, so a different value makes every roundup unsubscribe link fail. If you do not have the value saved, stop and ask before changing anything: changing `AUTH_SECRET` on the Pages project breaks every existing account.
- [ ] Confirm the schedule: open **Workers & Pages**, then `extern-insider-roundup`, then **Settings**, then **Triggers**. It should show `*/15 14-17 * * TUE`.
  - That means: the week's roundup starts every **Tuesday at 14:00 UTC**, which is **9:00 am in Toronto in winter (EST)** and **10:00 am in summer (EDT)**.
  - The later firings the same morning (every 15 minutes until 17:45 UTC) only finish a big list. Once the week's run is done, they do nothing.
- [ ] Check the health line. The Worker writes this line at every firing, with no secret in it: open the Worker, then **Logs**, and look for `mail status: provider resend, mailer configured: yes, address set: yes`. The website writes `mail not sent <email type> <reason>` in the Pages project's Functions logs whenever an email could not go out.

## (g) Test checklist

Test on a preview deployment first: add the same `RESEND_API_KEY`, `MAILING_ADDRESS` (and `MAIL_FROM` if you changed it) to the Pages **Preview** environment. Preview has its own database, so tests there never touch real subscribers.

- [ ] **Sign-in code.** Ask for a code on the preview's sign-in page, or run `curl -X POST https://<preview address>/api/auth/request-code -H 'content-type: application/json' -d '{"email":"<your address>"}'`. The email arrives with the code in the subject: `Your Extern Insider code is 123456`.
- [ ] **Inbox checks.** In Gmail, open that email, then the three-dot menu, then **Show original**. SPF, DKIM and DMARC should all say `PASS`.
- [ ] **Signup and confirm.** Sign up on the preview's signup form. The confirmation email says the link works for 7 days. Click the link. The page confirms you, and a short welcome email arrives.
- [ ] **Unsubscribe link.** In the welcome email, click **Unsubscribe**, then the button on the page. It says you are unsubscribed.
- [ ] **One-click header.** Sign up and confirm again. In **Show original** of the welcome email, find `List-Unsubscribe: <https://.../api/unsubscribe?t=...>` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`. Test it with the URL from inside the angle brackets: `curl -X POST "https://.../api/unsubscribe?t=..." -d "List-Unsubscribe=One-Click"` answers `{"ok":true}`.
- [ ] **Roundup dry run** (sends nothing, writes nothing). In `workers/roundup/wrangler.toml`, set `ROUNDUP_DRY_RUN = "1"` and temporarily set `crons = ["*/5 * * * *"]`. Deploy. Within 5 minutes the Worker's **Logs** show `roundup runKey=... status=dry-run postings=N recipients=M`. Then set both back (`"0"` and `"*/15 14-17 * * TUE"`) and deploy again.
- [ ] **Real roundup test** (only before launch, when your own address is the only confirmed subscriber in production): same as the dry run with `ROUNDUP_DRY_RUN = "0"`. A roundup arrives. Note that this uses up the current week: the postings it listed are not sent again, and the next roundup goes out next Tuesday. Set the cron back afterwards.

## (h) What emails the product sends

| Email | Sent when | Type | Who gets it |
|---|---|---|---|
| Sign-in code | Someone asks for a code on the sign-in page or in the app | Transactional (not marketing) | The address that asked |
| Signup confirmation | Someone presses a signup button | List email (has an unsubscribe link) | The address typed in. Nothing else is sent until they confirm. |
| Welcome | Right after the first confirm | List email | The address that confirmed |
| Weekly roundup | Tuesday morning, only when there are new open postings | List email | Confirmed subscribers who have not unsubscribed |
| Daily alert (off, see section i) | A morning when there are new open postings, at most once a day | List email | Confirmed subscribers who agreed to the daily text |
| Purchase receipt | Not sent by this code | n/a | Stripe can send its own receipt if you turn it on in Stripe (Settings, Customer emails). Apple sends its own for app purchases. |

The roundup lists only postings that are open in the public feed and were not in an earlier roundup. Closed and unconfirmed postings are left out. A talent pool is labelled "TALENT POOL, not a posted vacancy".

### Costs and limits

- **Resend:** check resend.com/pricing for the current numbers. The free plan has had a small daily cap (100 emails a day in 2025). Once the list is near that size, a roundup would be cut off partway, so move to a paid plan before that.
- **Cloudflare Workers:** cron schedules are included in the free plan. The free plan limits how many outside requests one run may make, so the Worker sends at most `ROUNDUP_MAX_SENDS` (40) emails per firing. With 16 firings each Tuesday morning, that is up to 640 people. Past that, use the Workers Paid plan and raise `ROUNDUP_MAX_SENDS`. Check Cloudflare's current Workers limits page before changing it.
- **D1:** the roundup adds a few small writes per subscriber per week. This is far inside the free plan.

### Unsubscribes and complaints

- The unsubscribe link and the one-click header both work right away, with no login. CASL requires acting within 10 business days.
- If someone replies asking to stop, unsubscribe them by hand the same day. Run this, with their address in both places:
  `npx wrangler d1 execute <database name> --remote --command "UPDATE consent_records SET withdrawn_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE withdrawn_at IS NULL AND email = 'person@example.com'; UPDATE subscribers SET status = 'unsubscribed', unsubscribed_at = COALESCE(unsubscribed_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')), confirm_token_hash = NULL WHERE email = 'person@example.com';"`
- Once a week, check Resend's **Emails** page for bounces and spam complaints. Unsubscribe any address that complained, with the same command. Nothing in the code does this automatically yet.

## (i) Daily alerts and following a hospital (both off)

Two optional features. Both are built and tested, and both are off. With them off, nothing about the email list changes.

### Daily alerts (`ROUNDUP_DAILY`)

What it does: a reader who agreed to daily alerts gets an email on any day the check finds new postings. At most one email a day. A day with nothing new sends nothing. This fixes the gap where a posting open from a Wednesday to the next Monday was never emailed.

The consent rule:

- The forms today promise "about once a week in hiring season". Daily alerts need different words, so they have their own consent text and version in `shared/contract.json`: `email.consentTextDaily` and `email.consentVersionDaily`.
- **The consent version a reader agreed to decides their cadence.** The daily version gets daily alerts. Any other version gets the Tuesday roundup, as before.
- Readers who agreed to weekly keep weekly. To switch, they unsubscribe and sign up again on a form that shows the daily text. Signing up again while still subscribed changes nothing, on purpose: otherwise anyone could change someone else's emails.
- The signup accepts the daily version only while `ROUNDUP_DAILY` is `1` on the Pages project. The weekly version keeps working, so the iPhone app and old pages still sign people up for weekly.

To turn it on:

- [ ] **Worker.** In `workers/roundup/wrangler.toml`, change the cron line to `crons = ["*/15 14-17 * * *"]` (every day, same hours) and set `ROUNDUP_DAILY = "1"`. From `workers/roundup/`, run `npx wrangler deploy`. Weekly readers still get their email on Tuesday only.
- [ ] **Pages project.** Production environment, **Variables and Secrets**: add `ROUNDUP_DAILY`, type **Text**, value `1`. Redeploy.
- [ ] **Forms.** Change the web forms to show `email.consentTextDaily` and send `email.consentVersionDaily`. Until a form does, nobody can agree to daily, and the daily runs send nothing.
- [ ] Check the Worker's **Logs** the next morning. Each firing writes one line per run, for example `roundup runKey=day-2027-01-19 status=done sent=3 failed=0`, and on Tuesdays a second line for the weekly run.

To turn it off: set the cron line back to `"*/15 14-17 * * TUE"`, set `ROUNDUP_DAILY` back to `"0"` in both places and deploy. Daily readers then get the Tuesday roundup, which is less than they agreed to.

Cost: a daily reader can get up to 7 emails a week instead of 1. Watch the Resend daily cap (see Costs and limits).

### Follow a hospital (`FOLLOW_HOSPITAL`)

What it does: a signup form on a posting page can send the hospital's id with the signup. The roundup then lists that hospital's postings first, and the subject names it, for example `New extern postings at SickKids (3)`.

What is stored: the address, the hospital id and the time, in the `follows` table. Nothing is stored while the flag is off. A follow is saved only with a new signup, never added to an address that is already confirmed. Every way of unsubscribing (the link, one-click, deleting the account, or the hand command above) deletes that address's follows, through a database trigger.

To turn it on:

- [ ] Apply the new table first. From `workers/roundup/`, run `npx wrangler d1 migrations apply <database name> --remote` and check that `0004_follows.sql` is applied.
- [ ] **Pages project.** Production environment: add `FOLLOW_HOSPITAL`, type **Text**, value `1`. Redeploy.
- [ ] **Worker.** In `workers/roundup/wrangler.toml`, set `FOLLOW_HOSPITAL = "1"`. Run `npx wrangler deploy`.

To turn it off: set `FOLLOW_HOSPITAL` back to `0` in both places. To also delete what was stored: `npx wrangler d1 execute <database name> --remote --command "DELETE FROM follows"`.

When a hospital is added to `data/hospitals.json`, add its feed id to `HOSPITAL_IDS` in `server/domain/follow.js`. `npm test` fails until you do. Until then, a signup that follows the new hospital is refused.

## Copy to change later

These are text changes for `shared/contract.json` and the site and app. The QA fixes change (Dec 3, 2026) applied the web ones:

- [ ] `address.postal` and `address.pending`: the real address, and `false` (step e). This is the launch blocker. Still open: only the owner has the address.
- [x] `email.consentPageCards`, the "What we send" card: applied. It no longer mentions a receipt. It now names the confirm link (works for 7 days), the one welcome email, and the sign-in code.
- [x] `email.sentBody` and `web.emailSentBody`: applied. Both end with "The link works for 7 days."
- [x] Error text for the `email_not_sent` reply (503): applied on the web as `web.emailNotSent` ("We could not send the email just now. Nothing was sent. Try again in a few minutes."). The signup forms, the sign-in page and the roundup box on /pass/active show it for that reply only. Still open in the iPhone app: the iOS build is in App Review and was not changed.
- [x] The `/email/confirmed` failure message (`web.confirmFailedBody`): applied. It says links work for 7 days and only once, and that signing up again sends a new link.
- [ ] Optional: `email.confirmedBody` could add "We also sent a short welcome email." Not applied.
- Also changed: `web.passActiveReceipt` said "Stripe has emailed your receipt." That is only true if Stripe receipts are turned on, so it now says "Stripe processed this payment." If you turn on Stripe receipts (Settings, Customer emails), you can say so again.

## Known risks

- **`AUTH_SECRET` must match** between the Pages project and the Worker, and must never change. A mismatch breaks the roundup's unsubscribe links. A change on the Pages project breaks every account.
- **Launch flag:** in production, the API answers nothing until `EI_LAUNCH` is `1`, and that includes the unsubscribe endpoint. If you ever turn `EI_LAUNCH` off, pause the roundup too (set `ROUNDUP_DRY_RUN = "1"` and deploy).
- **The first roundup lists every open posting**, because nothing was announced before it.
- **Missed week:** if Resend is down, the daily cap is hit, or the key is wrong, the run stops and later firings that morning retry. If it is still not finished by 17:45 UTC, the people not reached miss that week. The log shows `status=stopped` with the reason, or `status=sending`.
- **A crash mid-send** can skip up to 10 people for that week. Nobody ever gets the same roundup twice.
- **No automatic bounce or complaint handling** yet: check Resend weekly (see above).
- **Preview sends real email** once it has `RESEND_API_KEY`. Only testers sign up there, but keep it in mind.
- **The address lives in three places** (Pages variable, Worker `wrangler.toml`, contract). Change all three together.
- **The roundup is only as fresh as the public feed.** If the site has not been rebuilt with new data, the roundup has nothing new and sends nothing.
