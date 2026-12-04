# iPhone app: links that open the website

## The risk

The iPhone app opens some pages of ontarioexterns.ca in Safari:

- `/guides` from a posting (`ios/ExternInsider/UI/Posting/PostingDetailView.swift`, around line 206)
- `/privacy` from Settings and Alerts (`SettingsView.swift`, `AlertsSettingsView.swift`, `EmailField.swift`)

Once the web pass is on (the `pass` flag), every website page has a "Pass" link in the header and footer, and some pages show the CA$9.99 price with a "Get the pass" button that leads to Stripe.

So an App Review reviewer could tap from the app to a web page, then to the Pass page, then to Stripe. Apple can read that as the app pointing people to a way to pay outside the App Store (App Store Review Guideline 3.1.1). That could get an app build rejected.

Today the live site is a main build with the pass off, so there is no Pass link yet. The risk starts when the web pass goes on.

## What we did on the website (applied)

- `assets/appmode.js` is a small script that every page loads first, in `<head>`. When a page is opened with `?from=app` in the address, it puts the class `from-app` on the page. It also remembers this for the rest of that Safari tab, so pages opened next are marked too.
- `assets/styles.css` hides, on a `from-app` page:
  - every link to `/pass` and `/sign-in`, including the header and footer "Pass" and "Sign in" links
  - every "Get the pass" button (`data-pass-cta`)
  - every element that shows the web price (`data-price`): the home pass card text, the hospital page pass box, the Pass page's buy form and lede, and the Terms paragraph with the price
- The script is a file in `assets/`, not inline, so the Content-Security-Policy (`script-src 'self'`) does not change.
- `tests/qa-fixes.test.mjs` checks that every page loads the script first, that the CSS rules exist, that the script marks the page for `?from=app` and for the next page in the same tab, and that outside `/app` no web price is shown anywhere except inside a hidden link or a `data-price` element.

The `/app` page (about the iPhone app) still shows the iPhone pass price. That is the App Store price of the app's own purchase, not a way to pay on the web.

## What this does not fix

The app does not add `?from=app` yet. Until it does, a page the app opens looks like any other visit, and nothing is hidden. The website side is ready, but it only works once the app sends the marker.

## Suggested fix for the next iPhone build (not applied)

This is a suggestion only. The iOS build in App Review was not changed.

Pick one:

1. **Add the marker.** Open website pages with `?from=app`, for example `https://ontarioexterns.ca/guides?from=app` and `https://ontarioexterns.ca/privacy?from=app`. The change is in `siteURL(_:)` in `PostingDetailView.swift`, `openSite(_:)` in `SettingsView.swift`, and the two `appendingPathComponent("privacy")` calls. Use `URLComponents` with a `from=app` query item so the path stays correct.
2. **Keep the reader in the app.** Show the guides and the privacy policy in an in-app sheet (for example `SFSafariViewController` or a native view) that loads the `?from=app` version, or a native copy with no pass links at all.

Either way, test it before submitting: open each link from the app, then try to reach `/pass` or any CA$ price by tapping around the site. Nothing should lead to a purchase.
