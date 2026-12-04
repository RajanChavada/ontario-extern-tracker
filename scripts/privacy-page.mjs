// The privacy policy text. It is built on every build, because the app and the App Store listing link to it.
// What it says must match what the code collects today. Sections for the email roundup, the web pass and signing in
// are added only when their flag is on, so a build that does not offer them does not describe them.
// When a flag is turned on for launch, re-read this against the code (see docs in the repo's open items).

export const PRIVACY_LOCATION = 'Brampton, Ontario, Canada';
export const PRIVACY_UPDATED = 'December 4, 2026';

/**
 * @param {{ contract: object, flags?: Record<string, boolean>, heatmap?: { region: string } | null }} options
 *   heatmap: set only when the build loads the optional heatmap tool (isHeatmapOn); region is where it stores data.
 * @returns {[string, string[]][]} heading and paragraphs
 */
export function privacySections({ contract: c, flags = {}, heatmap = null }) {
  const email = c.brand.contactEmail;
  // Every key the website keeps in your browser (assets/analytics.js lists them), and only those this build uses.
  const stored = [
    'et_last_visit_day (kept until you clear it): the date of your last visit, so we can count return visits.',
    'et_prev_visit_day (kept until you close the tab): the date of the visit before this one, so we can mark postings that are new since then.',
    'et_saved_v1 (kept until you clear it): the postings you saved and the dates you marked them applied.',
    'ei_from_app (kept until you close the tab): a mark that the page was opened from our iPhone app, so it hides links the app does not allow.',
    ...(flags.questions ? ['et_practice_v1 (kept until you clear it): which practice answers you have opened in each set.'] : []),
    ...(flags.signup ? ['ei_signup_email (kept until you close the tab): the address you just signed up with, to show it back to you on the next page.'] : []),
    ...(flags.pass ? [
      'ei_signin_email (kept until you close the tab): the address you typed on the pass page, to fill in the sign-in page.',
      'ei_buy and ei_checkout (kept until you close the tab): marks that you pressed Buy or went to the payment page, so we can take you to the right page when you come back.',
    ] : []),
  ];
  const sections = [
    ['Who we are', [
      `Extern Insider is run by Rajan Chavada in ${PRIVACY_LOCATION}. It is independent and is not part of any hospital, Ontario Health or the Ministry of Health.`,
      `You can reach us at ${email}.`,
    ]],
    ['Reading the list on the website', [
      'You can read every posting without an account, and we do not ask for your name or email to do it.',
      'We count visits and clicks with Umami, an analytics service that does not use cookies and does not follow you from site to site. We ask it to respect your browser\'s Do Not Track setting. It tells us things such as which page was opened and which hospital\'s apply link was clicked. It does not tell us who you are.',
      'We also count which parts of a page get attention. Each page is split into named areas, such as the list of postings or the signup box. Umami records when an area comes into view, about how long it stayed on screen (in ranges such as 3 to 10 seconds), which area a link or button was clicked in, how far down the page you scrolled (a quarter, half, three quarters or all of it), and quick repeated clicks in one spot, which suggest something did not work. These records never include what you type, your email address, or your program or year.',
      'Our website is hosted by Cloudflare. Like any host, its servers see your IP address and basic request details in routine logs when you load a page.',
    ]],
    ['What the website keeps in your browser', [
      'The website keeps a few small values in your browser\'s own storage. They stay on your device. We never read them from our server and never send them to Umami or any other service. Clearing this site\'s data in your browser removes them.',
      ...stored,
    ]],
    ...(heatmap ? [['Click and scroll heatmaps', [
      'On most pages we also use PostHog to draw heatmaps: maps of where readers click and how far they scroll. It records where on the page each click lands, how far the page was scrolled, the page address and the link or button clicked.',
      'It does not record what you type (every field is masked), it does not record your screen as a video, and it sets no cookies and keeps nothing in your browser, so each page you open counts as a new visitor. It never runs on the sign-in, pass or email pages.',
      `PostHog stores these records on its servers in ${heatmap.region}, outside Canada, and keeps them for up to 2 years.`,
      'To opt out, turn on Do Not Track in your browser. The heatmap tool then does not load at all.',
    ]]] : []),
    ['The iPhone app', [
      'The app has no account and no sign-in. It has no analytics, no advertising and no tracking.',
      'Your saved postings, the ones you mark as applied and your alert choices stay on your phone. We do not receive them.',
      'The app loads the posting list from ontarioexterns.ca. Like any request to a website, that request shows your IP address to our host.',
      'Closing reminders are set on your phone by the app. They are scheduled on the device and are not sent from a server. We do not send push notifications from a server.',
    ]],
    ['The optional pass in the iPhone app', [
      'Apple takes the payment for the pass in the app. We never see your card number or your Apple ID details. Apple\'s own privacy policy covers what Apple collects.',
      'With an active pass, the app may send Apple\'s signed record of that purchase to our server to confirm it. We use it only to confirm the pass and to unlock what comes with it.',
    ]],
  ];
  if (flags.signup) {
    sections.push(['Email roundup', [
      'If you sign up, we keep your email address, the date and time you signed up, the form you used and the consent text you saw. We use the address only to send the roundup. Every email has an unsubscribe link.',
    ]]);
  }
  if (flags.pass) {
    sections.push(['The pass on the website', [
      'If you buy a pass on the website, we keep the email you signed in with and a record that the pass is on or off. Stripe takes the payment on its own page. We never see or store your card number.',
    ]]);
    sections.push(['Signing in', [
      'We email a 6-digit code and set one cookie that keeps you signed in. We do not use it to follow you around the site.',
    ]]);
  }
  sections.push(['Sharing', [
    'We do not sell your details. We do not show ads. We do not share anything with a hospital, a school or an advertiser, and hospitals never see who has a pass.',
    `The services that help us run Extern Insider handle data only to do that job. Today they are Cloudflare for hosting, Umami for visit counts${heatmap ? ', PostHog for heatmaps' : ''} and Apple for purchases in the app.`,
  ]]);
  sections.push(['Your choices', [
    `To ask what we hold about you, or to have it deleted, write to ${email}. If you only use the app, we hold nothing about you beyond routine server logs, and you can remove everything the app stores by deleting the app.`,
  ]]);
  sections.push(['Changes', [
    'If we start collecting something new, such as an email address, we will update this page before we do. The date at the top shows when it last changed.',
  ]]);
  return sections;
}
