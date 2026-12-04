# Design notes (v0.4)

v0.4 replaces v0.3. The approved v3.1 screens (43 frames, December 2026) are the design. Where v0.3 and v3.1 disagree, v3.1 wins.

## What changed from v0.3

- **Name:** the product is "Extern Insider". The old name "Ontario Extern Tracker" is gone from every page.
- **Look:** v0.3 was a plain editorial table with no cards. v3.1 uses cards with a navy outline and a flat navy drop shadow, rounded headings, and badges.
- **Colour:** v0.3 had one blue accent and three status colours. v3.1 has a navy and yellow palette (below).
- **Status:** v0.3 showed status as coloured words. v3.1 shows a badge with a word in it. The words and the rules behind them did not change.
- **Home page:** the "Your criteria" matcher is not in v3.1 and left the page. The posting page lists the requirements as "Open to".
- **New surfaces:** email signup, practice questions, the Extern Insider Pass, sign-in, and a native iPhone app.

## Tokens

One file owns every value: `shared/contract.json`, key `tokens`. The website's CSS custom properties and the app's `Theme` both read it. The build fails if the CSS and the file disagree.

| Token | Value | Used for |
|---|---|---|
| navy | `#14213D` | text, outlines, shadows |
| paper | `#FBFAF7` | page background |
| yellow | `#FFD60A` | the one primary button on a screen, the NEW badge |
| ink | `#1F4F8F` | links |
| red | `#E63946` | the border and dot of the "closing soon" badge. Never text. |
| canvas | `#ECE9E1` | area behind the page on wide screens |
| tint | `#FFFBE0` | pass card and signup card background |
| muted | navy at 68% | secondary text |

- **Corners:** card 18, button 16, input 12, badge 11.
- **Outlines:** 1.5 px on cards, 2 px on buttons.
- **Shadow:** flat navy, 3 px below a card and 4 px below the primary button.
- **Headings:** the system rounded face (`ui-rounded`, SF Pro Rounded), with the system sans face as fallback. Body text is the system sans face.
- **Contrast:** every text pair is at least 4.5:1 (lowest is 5.11:1). Red on paper is 3.99:1, which is why red is never a text colour. Check with `node scripts/verify/contrast.mjs`.

## Rules

1. **One yellow button per screen.** Everything else is a white button or a text link.
2. **"Apply" always opens the hospital's own posting.** The button names the hospital's site.
3. **Every posting shows when it was last checked.** If a closing date has no time, the page says "Time not stated". It never makes one up.
4. **A talent pool is never called a vacancy, an opening or an open position.**
5. **"Open" needs an https link that was checked in the last 7 days.** Otherwise the badge says "Unconfirmed".
6. **Practice questions always carry the label** "Practice questions, not the hospital's actual questions", the date they were generated, a "Sourced from" list, and how they were made.
7. **Locked questions show a count and a category only.** Their text is never on the page.
8. **The pass is one payment with no end date.** No subscription words, no countdowns, no buyer counts, no testimonials. The refund sentence comes from one constant.
9. **Under every email form:** who sends the email, why, how to unsubscribe, and a contact email. No postal mailing address. No box is ticked in advance.
10. **Tap targets are at least 44 points.** Text follows the reader's text-size setting.
11. **No `JobPosting` structured data.** The site is a tracker, not a job board.

## Sizes

- **App:** iPhone only, portrait. Frames are drawn at 393 x 852 points.
- **Website:** desktop frames are drawn for a 1280 px wide page. Every page must also fit 980 px and 393 px with no sideways scroll.

## Still to confirm with the owner

- The logo file was cut out of the v3.1 design file. See `docs/product/build-log/open-items.md`, item O-006.
