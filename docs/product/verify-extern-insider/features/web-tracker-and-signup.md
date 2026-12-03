# Website tracker and email signup

## Sub-features

- Home page tables of postings (`/`), built from the feed and redrawn in the browser with today's date.
- Posting page (`/p/{id}`) with last-checked stamp, closing date, "Apply" link to the hospital, and the free question sample.
- Email signup with a confirmation link (`/email`, `/email/sent`, `/email/confirmed`, `/email/unsubscribe`).
- Hospitals list (`/hospitals`), draft `/privacy` and `/terms`.

## How to get to it (user POV)

1. Open the site. The home page lists postings in groups.
2. Click a posting to open its page. "Apply" opens the hospital's own site.
3. Type an email in the signup card and press the button. A "check your email" page appears.
4. Open the link in the email. A "you're subscribed" page appears.
5. The unsubscribe link in any email removes the address.

## Driving it with the dev server and Chrome

- Start the dev server (see `SKILL.md`, Launch). Drive pages with `launchChrome()` from `scripts/verify/_tools.mjs`.
- The confirmation link is in `GET /__dev/mail` (`data.confirmUrl`). The unsubscribe link is `data.unsubscribeUrl`.
- `node scripts/verify/capture-web.mjs` reaches every frame state by itself. Read its top comment.
- Rules to check on every page: last-checked stamp on each posting, "Time not stated" when a date has no time, a talent pool never called a vacancy or opening, sender, purpose, unsubscribe, contact and postal address under every signup form, no ticked box.

## Gotchas

- A `main` build has no signup form and no email pages unless `EI_LAUNCH=1`. Use a preview build.
- The postal address is a "pending" placeholder on purpose. A launch build fails until the owner supplies the street line.
- Signup is rate limited: 3 per email per hour.
- The page must not use inline scripts or styles. The server sends the real CSP, so a violation shows in the browser console.
