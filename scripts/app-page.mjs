// The iPhone app: the /app page and the card on the home page. Copy comes from shared/contract.json (web.app).
// The App Store button, the Smart App Banner and the schema installUrl exist only when appStoreLive is true
// (APP_STORE_LIVE=1 at build time, see scripts/flags.mjs). Until the listing is public the page says
// "Coming soon to the App Store" and links nowhere.
import { esc, layout, logo, ldScript, faqNode, GUIDES_PATH } from './site-pages.mjs';
import { fill } from '../assets/render.js';

const price = (c) => c.pass.priceDisplay;
const A = (c) => c.web.app;

const storeButton = (c, cls = 'btn primary fit') => `<a class="${cls}" href="${esc(c.apple.appStoreUrl)}" data-app-store>${esc(A(c).storeButton)}</a>`;
const soonBadge = (c) => `<span class="badge new">${esc(A(c).soonBadge)}</span>`;

/** Smart App Banner. Short form only: the app has no URL handler yet, so no app-argument. */
export const smartBanner = (c) => `<meta name="apple-itunes-app" content="app-id=${esc(c.apple.appStoreId)}">`;

/**
 * The block on the home page: a short, factual pointer to /app. One line until the App Store listing is live.
 * No price while the web pass is off (passOn false): there would be nothing on this site to buy.
 */
export function appCard(c, { appStoreLive, passOn = false }) {
  const a = A(c);
  const shot = a.shots[0];
  if (!appStoreLive) return `<p class="w-card appline"><a class="link" href="/app">${esc(a.cardLine)}</a></p>`;
  return `<div class="w-card appcard">
      <div class="appcopy">
        <div class="row gap8 mb10"><span class="badge">${esc(a.badge)}</span></div>
        <h2>${esc(a.title)}</h2>
        <p${passOn ? ' data-price' : ''}>${esc(passOn ? fill(a.cardLead, { price: price(c) }) : a.cardLeadNoPrice)}</p>
        <div class="appbtns">${storeButton(c)}<a class="tlink" href="/app">${esc(a.aboutLink)}</a></div>
      </div>
      <img class="appshot" src="/assets/app/${esc(shot.file)}" alt="${esc(shot.alt)}" width="660" height="1434" loading="lazy" decoding="async">
    </div>`;
}

export function appFaqs(c, { appStoreLive }) {
  const a = A(c);
  const store = appStoreLive ? a.storeStatusLive : a.storeStatusSoon;
  return a.faq.map((f) => ({ q: fill(f.q, { price: price(c) }), a: fill(f.a, { price: price(c) }) + (f.store ? ` ${store}` : '') }));
}

function appSchema(c, site, appStoreLive) {
  const a = A(c);
  const url = `${site}/app`;
  return {
    '@type': 'MobileApplication', '@id': `${url}#app`, name: c.brand.name, operatingSystem: 'iOS 17.0 or later',
    applicationCategory: 'EducationalApplication', url,
    ...(appStoreLive ? { installUrl: c.apple.appStoreUrl } : {}),
    description: fill(a.description, { price: price(c) }) + ' Not affiliated with any hospital.',
    inLanguage: 'en-CA', publisher: { '@id': `${site}/#org` },
    // No aggregateRating: there are no ratings. The app is free; the pass is a separate one-time offer.
    offers: { '@type': 'OfferCatalog', name: `${c.brand.name} prices`, itemListElement: [
      { '@type': 'Offer', name: `${c.brand.name} app`, price: '0', priceCurrency: 'CAD', availability: 'https://schema.org/InStock' },
      { '@type': 'Offer', name: c.pass.name, price: String(c.pass.priceCents / 100), priceCurrency: 'CAD', availability: 'https://schema.org/InStock' },
    ] },
  };
}

/** The /app page. Always built; the store button is added only when appStoreLive. */
export function appPage({ contract: c, flags, feed, site, appStoreLive }) {
  const a = A(c);
  const sub = { price: price(c) };
  const faqs = appFaqs(c, { appStoreLive });
  const url = `${site}/app`;
  const head = ldScript([appSchema(c, site, appStoreLive), faqNode(url, faqs)]);
  const body = `<div class="w-page prose app-page" data-zone="app">
    <p class="crumbs"><a href="/">${esc(c.brand.name)}</a></p>
    <div class="app-hero">
      <div>
        <h1 class="w-h1">${esc(a.title)}</h1>
        <p class="lead">${esc(fill(a.lead[0], sub))}</p>
        <p>${esc(fill(a.lead[1], sub))}</p>
        <div class="appbtns">${appStoreLive ? storeButton(c) : soonBadge(c)}<a class="btn ${appStoreLive ? '' : 'primary '}fit" href="/">${esc(c.web.seeOpenPostings)}</a></div>
        <p class="muted tiny">${esc(appStoreLive ? a.requirements : `${a.soonNote} ${a.requirements}`)}</p>
      </div>
      <img class="appshot" src="/assets/app/${esc(a.shots[0].file)}" alt="${esc(a.shots[0].alt)}" width="660" height="1434" decoding="async">
    </div>
    <h2>${esc(a.shotsTitle)}</h2>
    <div class="appshots" role="list">${a.shots.slice(1).map((s) => `<img role="listitem" src="/assets/app/${esc(s.file)}" alt="${esc(s.alt)}" width="660" height="1434" loading="lazy" decoding="async">`).join('')}</div>
    <h2>${esc(a.freeTitle)}</h2>
    <ul>${a.free.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
    <h2>${esc(fill(a.passTitle, sub))}</h2>
    <ul>${a.pass.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
    <p>${esc(fill(a.passPrice, sub))}</p>
    <p><b>${esc(c.web.passCantTitle)}</b></p>
    <ul>${c.web.passCant.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
    <p>${esc(fill(c.brand.independentLine, { count: feed.hospitals.length }))} ${esc(a.independentExtra)}</p>
    <h2>${esc(a.faqTitle)}</h2>
    ${faqs.map((f) => `<p><strong>${esc(f.q)}</strong> ${esc(f.a)}</p>`).join('\n    ')}
    ${appStoreLive ? `<p>${storeButton(c, 'btn primary fit')}</p>` : ''}
    <h2>${esc(a.linksTitle)}</h2>
    <ul>
      <li><a class="link" href="/">${esc(c.web.nav.openings)}</a></li>
      <li><a class="link" href="/what-is-a-clinical-extern-ontario">${esc(c.web.explainerLink)}</a></li>
      <li><a class="link" href="${GUIDES_PATH}/talent-pool-vs-vacancy">${esc(a.poolLink)}</a></li>
    </ul>
  </div>`;
  return layout({ title: a.pageTitle, description: fill(a.description, sub), body, flags, head });
}

export function appPages(ctx) {
  return [{ file: 'app.html', path: '/app', html: appPage({ contract: ctx.contract, flags: ctx.build.flags, feed: ctx.feed, site: ctx.site, appStoreLive: ctx.appStoreLive }), type: 'website' }];
}
