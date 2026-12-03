// The privacy policy text. It is built on every build, because the app and the App Store listing link to it.
// What it says must match what the code collects today. Sections for the email roundup, the web pass and signing in
// are added only when their flag is on, so a build that does not offer them does not describe them.
// When a flag is turned on for launch, re-read this against the code (see docs in the repo's open items).

export const PRIVACY_LOCATION = 'Brampton, Ontario, Canada';
export const PRIVACY_UPDATED = 'December 3, 2026';

/** @returns {[string, string[]][]} heading and paragraphs */
export function privacySections({ contract: c, flags = {} }) {
  const email = c.brand.contactEmail;
  const sections = [
    ['Who we are', [
      `Extern Insider is run by Rajan Chavada in ${PRIVACY_LOCATION}. It is independent and is not part of any hospital, Ontario Health or the Ministry of Health.`,
      `You can reach us at ${email}.`,
    ]],
    ['Reading the list on the website', [
      'You can read every posting without an account, and we do not ask for your name or email to do it.',
      'We count visits and clicks with Umami, an analytics service that does not use cookies and does not follow you from site to site. We ask it to respect your browser\'s Do Not Track setting. It tells us things such as which page was opened and which hospital\'s apply link was clicked. It does not tell us who you are.',
      'Your browser keeps one date in its own storage so we can estimate how many visits are return visits. It is not an identifier and it stays on your device.',
      'Our website is hosted by Cloudflare. Like any host, its servers see your IP address and basic request details in routine logs when you load a page.',
    ]],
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
    'The services that help us run Extern Insider handle data only to do that job. Today they are Cloudflare for hosting, Umami for visit counts and Apple for purchases in the app.',
  ]]);
  sections.push(['Your choices', [
    `To ask what we hold about you, or to have it deleted, write to ${email}. If you only use the app, we hold nothing about you beyond routine server logs, and you can remove everything the app stores by deleting the app.`,
  ]]);
  sections.push(['Changes', [
    'If we start collecting something new, such as an email address, we will update this page before we do. The date at the top shows when it last changed.',
  ]]);
  return sections;
}
