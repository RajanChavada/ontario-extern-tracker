// The iPhone app page, the home card, the store flag (APP_STORE_LIVE) and the brand on every title tag.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { buildSite, builtFiles } from './helpers/builds.mjs';

const root = new URL('../', import.meta.url).pathname;
const contract = JSON.parse(readFileSync(root + 'shared/contract.json', 'utf8'));
const main = buildSite({ mode: 'main' });
const live = buildSite({ mode: 'main', extraEnv: { APP_STORE_LIVE: '1' } });
const preview = buildSite({ mode: 'preview' });
after(() => { for (const b of [main, live, preview]) rmSync(b.out, { recursive: true, force: true }); });
const read = (b, f) => readFileSync(join(b.out, f), 'utf8');
const htmlFiles = (b) => builtFiles(b.out).filter((f) => f.endsWith('.html'));
const plain = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const STORE = contract.apple.appStoreUrl;

test('the three builds work', () => { for (const b of [main, live, preview]) assert.equal(b.code, 0, b.stderr); });

test('the App Store listing is not public by default: no store link, no Smart App Banner, no installUrl, in main or preview', () => {
  for (const b of [main, preview]) {
    for (const f of builtFiles(b.out).filter((x) => /\.(html|txt|xml|json)$/.test(x))) {
      const text = read(b, f);
      assert.equal(text.includes('apps.apple.com'), false, `${f}: a store link`);
      assert.equal(text.includes('apple-itunes-app'), false, `${f}: a Smart App Banner`);
      assert.equal(text.includes('installUrl'), false, `${f}: installUrl`);
    }
    const page = plain(read(b, 'app.html'));
    assert.ok(page.includes(contract.web.app.soonBadge), 'says coming soon');
    assert.ok(page.includes(contract.web.app.soonNote));
    // until the listing is live the home card is one line, with no price
    const card = read(b, 'index.html').match(/<p class="w-card appline">[\s\S]*?<\/p>/);
    assert.ok(card && plain(card[0]).includes(contract.web.app.cardLine) && card[0].includes('href="/app"'), 'the home card is one line linking to /app');
    assert.equal(card[0].includes(contract.pass.priceDisplay), false, 'no price on the home card');
  }
});

test('with APP_STORE_LIVE=1 the button, the Smart App Banner and installUrl appear, and nothing else turns on', () => {
  const banner = `<meta name="apple-itunes-app" content="app-id=${contract.apple.appStoreId}">`;
  for (const f of htmlFiles(live).filter((x) => x !== '404.html')) assert.ok(read(live, f).includes(banner), `${f}: the Smart App Banner`);
  const app = read(live, 'app.html');
  assert.ok(app.includes(`href="${STORE}"`), 'the store button');
  assert.ok(app.includes(`"installUrl":"${STORE}"`), 'installUrl in the JSON-LD');
  assert.equal(plain(app).includes(contract.web.app.soonBadge), false, 'no coming-soon text once live');
  assert.ok(read(live, 'index.html').includes(`href="${STORE}"`), 'the home card button');
  assert.ok(!read(live, 'index.html').includes('app-id=') || read(live, 'index.html').includes('app-id=6842622506'));
  assert.equal(builtFiles(live.out).includes('pass.html'), false, 'APP_STORE_LIVE does not turn the pass on');
  assert.equal(builtFiles(live.out).includes('privacy.html'), true);
  // the banner uses the short form only: there is no URL handler in the app yet
  assert.equal(read(live, 'index.html').includes('app-argument'), false);
});

test('/app answers the question, tells the truth about the price, and has FAQ and app schema without a rating', () => {
  const html = read(main, 'app.html');
  const text = plain(html);
  const a = contract.web.app;
  const price = contract.pass.priceDisplay;
  assert.ok(text.includes(a.lead[0]));
  assert.ok(text.includes(a.lead[1].replace('{price}', price)));
  for (const need of ['7 practice sets', 'interview guide', 'No subscription', 'not affiliated with any hospital', 'iOS 17']) assert.ok(text.includes(need), need);
  for (const item of a.free) assert.ok(text.includes(item.replace(/&/g, '&')), item);
  assert.match(html, /<h1 class="w-h1">Extern Insider for iPhone<\/h1>/);
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  const types = ld['@graph'].map((n) => n['@type']);
  assert.deepEqual(types, ['MobileApplication', 'FAQPage']);
  const mobile = ld['@graph'][0];
  assert.deepEqual(mobile.offers.itemListElement.map((o) => [o.name, o.price, o.priceCurrency]), [['Extern Insider app', '0', 'CAD'], ['The Extern Insider Pass', '9.99', 'CAD']].map(([n, p, c]) => [n === 'The Extern Insider Pass' ? contract.pass.name : n, p, c]));
  assert.equal(ld['@graph'][1].mainEntity.length, a.faq.length);
  for (const f of builtFiles(main.out).filter((x) => x.endsWith('.html'))) assert.equal(/aggregateRating|ratingValue|reviewCount/.test(read(main, f)), false, `${f}: a rating`);
  assert.ok(read(main, 'sitemap.xml').includes('<loc>https://ontarioexterns.ca/app</loc>'));
  assert.ok(read(main, 'llms.txt').includes('/app'));
  assert.equal(text.includes('\u2014'), false, 'no long dash');
});

test('the footer links to /app on every page, and the home page has the app card', () => {
  for (const f of htmlFiles(main)) assert.ok(read(main, f).includes(`href="/app">${contract.web.app.footerLink}</a>`), f);
  assert.match(read(main, 'index.html'), /class="w-card appline"/);
  // the full card once the app is live; with the web pass off (main) it shows no price
  const live1 = read(live, 'index.html').match(/<div class="w-card appcard">[\s\S]*?<\/div>\s*<img/);
  assert.ok(live1, 'the live home card');
  assert.equal(live1[0].includes(contract.pass.priceDisplay), false, 'no price on the home card while the pass is off');
  assert.ok(plain(live1[0]).includes(contract.web.app.cardLeadNoPrice));
});

test('/app has a primary "See open postings" button under the hero', () => {
  const hero = read(main, 'app.html').match(/<div class="app-hero">[\s\S]*?<\/div>\s*<img/)[0];
  assert.match(hero, new RegExp(`<a class="btn primary fit" href="/">${contract.web.seeOpenPostings}</a>`));
});

test('the screenshots are optimized webp files that ship, each with alt text and a size', () => {
  const html = read(main, 'app.html');
  for (const s of contract.web.app.shots) {
    const file = `assets/app/${s.file}`;
    assert.ok(builtFiles(main.out).includes(file), file);
    assert.ok(statSync(join(main.out, file)).size < 120 * 1024, `${file} is under 120 KB`);
    assert.equal(readFileSync(join(main.out, file)).subarray(8, 12).toString(), 'WEBP', file);
    assert.match(html, new RegExp(`src="/assets/app/${s.file}" alt="[^"]+" width="660" height="1434"`), `${file}: alt and size`);
  }
  assert.ok(!/\$\d|CA\$/.test(contract.web.app.shots.map((s) => s.alt).join(' ')), 'no price in alt text');
});

test('every title tag carries the brand, the home page leads with it, and Ontario stays in the words', () => {
  for (const b of [main, preview]) {
    for (const f of htmlFiles(b)) {
      const html = read(b, f);
      const title = html.match(/<title>([^<]+)<\/title>/)[1];
      assert.ok(title.includes('Extern Insider'), `${f}: ${title}`);
      assert.equal(/Extern Insider.*\| Extern Insider/.test(title), false, `${f}: the brand twice: ${title}`);
      if (html.includes('og:title')) assert.ok(html.includes(`<meta property="og:title" content="${title}">`), `${f}: og:title matches`);
    }
  }
  const home = read(main, 'index.html').match(/<title>([^<]+)<\/title>/)[1];
  assert.match(home, /^Extern Insider \| Nursing externships in Ontario/);
  assert.match(read(main, 'hospitals.html').match(/<title>([^<]+)<\/title>/)[1], /Ontario nursing extern postings \| Extern Insider$/);
});
