# Website pass, sign-in and practice questions

## Sub-features

- Pass page (`/pass`) and pass-active page (`/pass/active`).
- Sign-in by email and 6-digit code (`/sign-in`).
- Checkout: a redirect to Stripe. Locally it is a fake page.
- Practice questions: index (`/questions`), per hospital (`/questions/{hospitalId}`), one set (`/practice?set={id}`).
- Refund: the pass turns off.

## How to get to it (user POV)

1. On a posting page, the questions card shows a few free questions and how many are locked.
2. "See the pass" opens `/pass`. Buy asks you to sign in first.
3. Type your email, then the code from the email.
4. Buy opens the payment page. After paying you land on `/pass/active`.
5. The practice page now shows every question.

## Driving it with the dev server and Chrome

- Sign-in code: `GET /__dev/mail`, field `data.code`.
- Pay: on the fake Stripe page click `#pay`. Cancel: click `#cancel`.
- Refund: `POST /__dev/stripe-event` with `{"type":"charge.refunded"}`, then reload.
- Sample set ids: `sunnybrook-medicine` (12 questions, 5 free) and `sunnybrook-hospital`.
- Check without a session: `GET /api/questions?set=sunnybrook-medicine` must contain no locked question text.
- Rules to check: the name "Extern Insider Pass", one payment, no end date, the refund sentence equal to `pass.refundText` in `shared/contract.json`, the label "Practice questions, not the hospital's actual questions", a "Sourced from" line, the SAMPLE mark, and no words like subscription, renews, reviewed, verified or official.

## Gotchas

- Signed out, Buy must go to `/sign-in?next=/pass`. This broke once when the email field was empty.
- 3 sign-in codes per email per 15 minutes. Use a new email per run.
- Stripe's real page (frame 39) is never opened. Only the redirect is checked.
- Real Stripe test mode needs a test key in the environment. Without one, say NOT VERIFIED for that path.
