// The built pages: what a preview ships, how each page is put together, and what a main build leaves out.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { buildSite, builtFiles } from './helpers/builds.mjs';
import { tokenProblems } from '../scripts/site-pages.mjs';
import { viewRows } from '../assets/render.js';
import { SURFACES } from '../server/domain/consent.js';

const root = new URL('../', import.meta.url).pathname;
const contract = JSON.parse(readFileSync(root + 'shared/contract.json', 'utf8'));
const css = readFileSync(root + 'assets/styles.css', 'utf8');
const preview = buildSite({ mode: 'preview' });
const main = buildSite({ mode: 'main' });
after(() => { for (const b of [preview, main]) rmSync(b.out, { recursive: true, force: true }); });

const read = (b, f) => readFileSync(join(b.out, f), 'utf8');
export const plain = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
const htmlFiles = (b) => builtFiles(b.out).filter((f) => f.endsWith('.html'));
const price = contract.pass.priceDisplay;
const webRefund = contract.pass.webRefundText.replace('{contactEmail}', contract.brand.contactEmail);

// architecture 10.1: page, and the words that must be on it
const PAGES = {
  'index.html': ['before they close.', contract.web.openingsTitle, contract.email.buttons.web, contract.pass.title, contract.pass.buttons.seeInside],
  'p/sunnybrook.html': ['Last checked', contract.feed.labels.finalWord, contract.questions.label, contract.questions.sourcedFromLead],
  'hospitals.html': ['hospitals we check'],
  'email.html': [contract.email.cardTitle, contract.email.consentPageTitle, contract.email.unsubscribeButton, contract.brand.contactEmail],
  'email/sent.html': [contract.email.sentTitleWeb, contract.web.backToPostings],
  'email/confirmed.html': [contract.email.confirmedTitle, contract.web.whatYoullGetTitle, contract.pass.title],
  'email/unsubscribe.html': [contract.web.unsubscribeTitle, contract.web.unsubscribeAction],
  'questions.html': [contract.web.questionsIndexTitle, contract.questions.label, contract.web.generalSetsTitle, contract.web.hospitalSetsTitle],
  'questions/sunnybrook-health-sciences-centre.html': ['Practice questions for Sunnybrook', contract.questions.label, contract.questions.sampleTag, `Get the pass · ${price}`],
  'questions/mackenzie-health.html': ['Practice questions for Mackenzie Health', contract.questions.label, contract.web.generalSetsTitle, `Get the pass · ${price}`],
  'practice.html': [contract.questions.label, contract.questions.sourcedFromLead, contract.questions.howMadeLead],
  'pass.html': [contract.pass.name, price, contract.pass.keepLine, webRefund, contract.web.lookInsideTitle, `Buy the pass · ${price}`],
  'pass/active.html': [contract.pass.activeTitleWeb, webRefund, contract.pass.buttons.openQuestions, contract.email.roundupCheckbox],
  'sign-in.html': [contract.auth.signInTitleWeb, contract.web.signInCodeSent, contract.auth.signInOnlyEmail],
  'privacy.html': [contract.web.privacyTitle, 'Brampton, Ontario, Canada', contract.brand.contactEmail, 'Last updated'],
  'terms.html': [webRefund],
};
const FLAGGED = Object.keys(PAGES).filter((f) => !['index.html', 'p/sunnybrook.html', 'hospitals.html', 'privacy.html'].includes(f));

test('a preview build has every page in the table, with its key words', () => {
  assert.equal(preview.code, 0, preview.stderr);
  const files = builtFiles(preview.out);
  for (const [file, words] of Object.entries(PAGES)) {
    assert.ok(files.includes(file), `${file} is not built`);
    const text = plain(read(preview, file));
    for (const word of words) assert.ok(text.includes(word), `${file}: "${word}" is missing`);
  }
  // a posting page and a questions page for every listing and hospital in the feed
  const feed = JSON.parse(read(preview, 'feed/v1/postings.json'));
  for (const p of feed.postings) assert.ok(files.includes(`p/${p.id}.html`), p.id);
  for (const h of feed.hospitals) assert.ok(files.includes(`questions/${h.id}.html`), h.id);
});

test('web fixes: practice crumb and last-checked line, email sent sentence, hospital sets, header and Buy wiring', () => {
  const crumb = read(preview, 'practice.html').match(/<p class="crumb">[\s\S]*?<\/p>/)[0];
  assert.match(crumb, /href="\/hospitals">Hospitals<\/a><span id="set-crumb">/, 'the crumb starts with Hospitals');
  const practice = readFileSync(root + 'assets/practice.js', 'utf8');
  assert.ok(practice.includes('W.postingLastChecked') && practice.includes('hospital.name'), 'practice.js adds the hospital and the posting stamp');
  assert.match(contract.web.postingLastChecked, /^Posting last checked \{when\}\.$/);
  assert.ok(plain(read(preview, 'email/sent.html')).includes('Tap it to confirm. We won\'t email you anything else until you do.'));
  assert.ok(!plain(read(preview, 'email/sent.html')).includes("you're on the list"));
  const hq = plain(read(preview, 'questions/sunnybrook-health-sciences-centre.html'));
  // a preview shows the real hospital-wide set and the two sample sets, so the totals row says All sets
  assert.ok(hq.includes('All sets') && hq.includes('Medicine posting:') && !hq.includes('Both sets'));
  // browser-only behaviour, proved with /tmp/ei-webfix/browser.mjs: signed-out Buy goes to /sign-in?next=/pass
  const passJs = readFileSync(root + 'assets/pass.js', 'utf8');
  assert.ok(passJs.includes("location.assign('/sign-in?next=/pass')") && passJs.includes('!valid && e.signedIn'), 'signed-out Buy never stops on /pass');
  assert.ok(readFileSync(root + 'assets/site.js', 'utf8').includes('e.signedIn && !e.hasPass'), 'header handles signed in without a pass');
});

test('every page: header, nav, main, footer, one h1, no inline style or script, a label for every control', () => {
  for (const file of htmlFiles(preview)) {
    const html = read(preview, file);
    const count = (re) => (html.match(re) || []).length;
    assert.equal(count(/<header[\s>]/g), 1, `${file}: one header`);
    assert.ok(count(/<nav[\s>]/g) >= 1, `${file}: a nav`);
    assert.equal(count(/<main[\s>]/g), 1, `${file}: one main`);
    assert.equal(count(/<footer[\s>]/g), 1, `${file}: one footer`);
    assert.equal(count(/<h1[\s>]/g), 1, `${file}: one h1`);
    assert.doesNotMatch(html, /\sstyle\s*=/, `${file}: no style attribute`);
    assert.doesNotMatch(html, /<style[\s>]/, `${file}: no style element`);
    for (const [tag] of html.matchAll(/<script\b[^>]*>/g)) assert.ok(/\ssrc="\/assets\/[a-z]+\.js\?v=[0-9a-f]{10}"/.test(tag) || tag.includes('type="application/ld+json"'), `${file}: inline script ${tag}`);
    assert.doesNotMatch(html, /\son[a-z]+="/, `${file}: no inline event handler`);
    // A hidden input is not a control (and may not carry a label), so it is left out.
    for (const [tag] of html.matchAll(/<(input|select|textarea)\b(?![^>]*\stype="hidden")[^>]*>/g)) {
      const id = (tag.match(/\sid="([^"]+)"/) || [])[1];
      assert.ok(/\saria-label="[^"]+"/.test(tag) || (id && html.includes(`for="${id}"`)), `${file}: no label for ${tag}`);
    }
    assert.match(plain(html), /not affiliated with any hospital/, `${file}: the independence line`);
  }
});

test('signup forms: no checkbox, and the sender, purpose, unsubscribe and contact email follow each one', () => {
  const forms = new Map(); // page -> the surfaces of its forms, in page order
  for (const file of htmlFiles(preview)) {
    const html = read(preview, file);
    for (const m of html.matchAll(/<form\b[^>]*data-signup="([a-z-]+)"[\s\S]*?<\/form>/g)) {
      forms.set(file, [...(forms.get(file) || []), m[1]]);
      assert.doesNotMatch(m[0], /type="checkbox"/, `${file}: a signup form has a checkbox`);
      assert.ok(m[1].startsWith('web-') && SURFACES.includes(m[1]), `${file}: ${m[1]} is not a surface the server records`);
      const after = plain(html.slice(m.index + m[0].length, m.index + m[0].length + 1500));
      for (const need of [contract.email.consentText, 'Unsubscribe any time', contract.brand.sender, contract.brand.contactEmail, contract.web.privacyLink]) {
        assert.ok(after.includes(need), `${file} (${m[1]}): "${need}" does not follow the form`);
      }
      for (const gone of ['Agosto', 'L7A', '5B1']) {
        assert.equal(after.includes(gone), false, `${file} (${m[1]}): web forms must not show "${gone}"`);
      }
    }
  }
  // Every page with a form, pinned exactly (R21): a form added, lost or moved to another page fails here.
  const feed = JSON.parse(read(preview, 'feed/v1/postings.json'));
  const v = viewRows(feed, feed.as_of);
  const guides = htmlFiles(preview).filter((f) => f === 'guides.html' || f.startsWith('guides/') || f === 'what-is-a-clinical-extern-ontario.html');
  assert.ok(guides.length >= 3, guides.join(', '));
  const want = {
    'index.html': ['web-home', 'web-mobile', 'web-home-end', 'web-after-apply'], // desktop, phone, after the list, apply panel
    'email.html': ['web-email'],
    ...Object.fromEntries(guides.map((f) => [f, ['web-guide']])),
    ...Object.fromEntries([...v.open, ...v.pools].map((r) => [`p/${r.p.id}.html`, ['web-after-apply']])),          // the apply panel
    ...Object.fromEntries([...v.closed, ...v.unconfirmed].map((r) => [`p/${r.p.id}.html`, ['web-posting']])),      // the roundup form
  };
  const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
  assert.deepEqual(sorted(Object.fromEntries(forms)), sorted(want));
});

test('the roundup checkbox is on /pass/active (after paying), starts empty, and no page ticks a box for the reader', () => {
  assert.doesNotMatch(read(preview, 'pass.html'), /id="roundup"/, 'not on the pay step');
  const box = read(preview, 'pass/active.html').match(/<input\b[^>]*id="roundup"[^>]*>/);
  assert.ok(box, 'the roundup checkbox is on /pass/active');
  assert.match(box[0], /type="checkbox"/);
  for (const file of htmlFiles(preview)) assert.doesNotMatch(read(preview, file), /<input\b[^>]*\schecked/, file);
  const after = plain(read(preview, 'pass/active.html').split(box[0])[1].slice(0, 700));
  for (const need of [contract.email.roundupCheckbox, contract.brand.sender, contract.brand.contactEmail]) assert.ok(after.includes(need), need);
  for (const gone of ['Agosto', 'L7A', '5B1']) assert.equal(after.includes(gone), false, gone);
});

test('a main build without launch has no flagged page, no link to one, no signup form and no pass card', () => {
  assert.equal(main.code, 0, main.stderr);
  const files = builtFiles(main.out);
  for (const file of FLAGGED) assert.equal(files.includes(file), false, `${file} must not be built`);
  assert.deepEqual(files.filter((f) => /^(questions|email|pass)\//.test(f) || /^assets\/(site|email|pass|signin|practice|questions)\.js$/.test(f)), []);
  for (const file of ['index.html', 'p/sunnybrook.html', 'hospitals.html', 'privacy.html']) assert.ok(files.includes(file), file);
  for (const file of htmlFiles(main)) {
    const html = read(main, file);
    assert.doesNotMatch(html, /href="\/(pass|sign-in|questions|practice|email|terms)(["/?#])/, `${file}: links to a flagged page`);
    assert.doesNotMatch(html, /data-signup|passcard|type="email"|assets\/site\.js/, `${file}: a flagged part is on the page`);
    if (file !== 'privacy.html') assert.equal(html.includes(contract.brand.contactEmail), false, `${file}: the contact address`);
    for (const gone of ['Agosto', 'L7A', '5B1']) assert.equal(html.includes(gone), false, `${file}: must not show "${gone}"`);
    assert.match(plain(html), /not affiliated with any hospital/, file);
  }
  const nav = read(main, 'index.html').match(/<nav class="site-nav"[\s\S]*?<\/nav>/)[0];
  assert.deepEqual([...nav.matchAll(/data-nav="(\w+)"/g)].map((m) => m[1]), ['openings', 'hospitals']);
  const full = read(preview, 'index.html').match(/<nav class="site-nav"[\s\S]*?<\/nav>/)[0];
  assert.deepEqual([...full.matchAll(/>([^<]+)<\/a>/g)].map((m) => m[1]), ['Openings', 'Hospitals', 'Practice questions', 'Pass', 'Email alerts', 'Sign in']);
});

test('a main build of real data has no SAMPLE tag; a preview of the v3.1 sample fixture still shows it', () => {
  assert.equal(main.code, 0, main.stderr);
  for (const file of htmlFiles(main)) {
    assert.doesNotMatch(read(main, file), /<span class="smp">/, `${file}: a main build of real data must not draw a SAMPLE tag`);
  }
  // Preview of real data may tag sample question sets (preview only). The hospital listings themselves must not.
  assert.doesNotMatch(read(preview, 'index.html'), /<span class="smp">/, 'index.html: real openings are not sample data');
  assert.doesNotMatch(read(preview, 'hospitals.html'), /<span class="smp">/, 'hospitals.html: real hospitals are not sample data');
  for (const file of htmlFiles(preview).filter((f) => f.startsWith('p/'))) {
    const mainCol = read(preview, file).match(/id="posting-main"[^>]*>([\s\S]*?)<\/div>\s*(?:<div class="qside">|<\/div>\s*<\/div>\s*<\/main>)/);
    assert.ok(mainCol, `${file}: posting column`);
    assert.doesNotMatch(mainCol[0], /<span class="smp">/, `${file}: the posting itself is not sample data`);
  }
  const fixture = buildSite({ mode: 'preview', data: root + 'tests/fixtures/v31-hospitals.json', today: '2026-12-02' });
  try {
    assert.equal(fixture.code, 0, fixture.stderr);
    const tag = `<span class="smp">${contract.questions.sampleTag}</span>`;
    assert.ok(read(fixture, 'index.html').includes(tag), 'the v3.1 fixture preview shows SAMPLE on the home page');
    const posting = builtFiles(fixture.out).find((f) => f.startsWith('p/') && f.endsWith('.html'));
    assert.ok(posting && read(fixture, posting).includes(tag), `${posting}: the v3.1 fixture preview shows SAMPLE on a posting page`);
  } finally {
    rmSync(fixture.out, { recursive: true, force: true });
  }
});

test('design tokens: styles.css equals the contract, and a changed value fails with the property named', () => {
  assert.deepEqual(tokenProblems(css, contract.tokens), []);
  const drift = tokenProblems(css.replace('--yellow: #FFD60A', '--yellow: #FFD700'), contract.tokens);
  assert.equal(drift.length, 1);
  assert.match(drift[0], /--yellow is #FFD700 .* the contract says #FFD60A/);
  assert.match(tokenProblems(css.replace('--radius-card: 18px;', ''), contract.tokens)[0], /--radius-card is missing/);
  assert.match(tokenProblems(css.replace(':root {', ':root { --accent: #123456;'), contract.tokens)[0], /--accent .* is not a design token/);
});

test('red is a border and dot colour only, never a text colour (D-024)', () => {
  assert.doesNotMatch(css, /(^|[;{\s])color\s*:\s*(var\(--red\)|#e63946)/im);
  assert.match(css, /\.badge\.soon \{ border-color: var\(--red\); \}/);
});

test('analytics: the web pass events are allowed and carry nothing but "from"; purchase_cancelled is the app\'s only', () => {
  const js = readFileSync(root + 'assets/analytics.js', 'utf8');
  // The web cannot tell a cancelled checkout from a slow webhook, so it never sends purchase_cancelled (R5).
  for (const name of contract.analytics.events.filter((n) => n !== 'purchase_cancelled')) assert.match(js, new RegExp(`\\b${name}: \\[(?:'from')?\\]`), name);
  assert.ok(contract.analytics.events.includes('purchase_cancelled'), 'the iPhone app still sends it');
  for (const file of readdirSync(root + 'assets').filter((f) => f.endsWith('.js'))) assert.doesNotMatch(readFileSync(root + 'assets/' + file, 'utf8'), /'purchase_cancelled'/, `${file} sends purchase_cancelled`);
  for (const file of ['site.js', 'pass.js', 'signin.js', 'practice.js', 'email.js', 'questions.js', 'home.js', 'posting.js']) {
    const src = readFileSync(root + 'assets/' + file, 'utf8');
    assert.doesNotMatch(src, /track\([^)]*\b(email|address|code|token)\b/, `${file}: nothing personal goes to analytics`);
    assert.doesNotMatch(src, /https?:\/\//, `${file}: same-origin requests only`);
  }
});

test('the privacy page is on a main build and says only what a build without the flags collects', () => {
  const text = plain(read(main, 'privacy.html'));
  for (const need of [contract.web.privacyTitle, 'Brampton, Ontario, Canada', contract.brand.contactEmail, 'Umami', 'Cloudflare', 'no analytics, no advertising and no tracking']) assert.ok(text.includes(need), need);
  for (const gone of ['Stripe', 'Email roundup', '6-digit code', contract.legal.draftBanner, 'Agosto', 'L7A', '5B1', '\u2014']) assert.equal(text.includes(gone), false, `main privacy page must not say "${gone}"`);
  assert.match(read(main, 'index.html'), /href="\/privacy"/, 'the footer links to it');
  assert.ok(read(main, 'sitemap.xml').includes('/privacy'), 'the sitemap lists it');
  assert.equal(builtFiles(main.out).includes('terms.html'), false, 'the terms stay unpublished');
  const full = plain(read(preview, 'privacy.html'));
  for (const need of ['Stripe', 'Email roundup', '6-digit code']) assert.ok(full.includes(need), `a build with the flags on says "${need}"`);
});

test('returning to /pass with the checkout marker still set goes to /pass/active, not a cancelled message', () => {
  const src = readFileSync(root + 'assets/pass.js', 'utf8');
  assert.match(src, /store\.get\(CHECKOUT\)[\s\S]{0,80}location\.replace\('\/pass\/active'\)/);
  assert.doesNotMatch(src, /store\.get\(CHECKOUT\)[\s\S]{0,120}purchase_cancelled/);
});


test('no built file, on main or preview, contains the owner\'s street address or postal code', () => {
  const needles = ['Agosto', 'L7A', '5B1'];
  for (const build of [main, preview]) {
    for (const file of builtFiles(build.out)) {
      const text = read(build, file);
      for (const gone of needles) {
        assert.equal(text.includes(gone), false, `${build.mode ?? 'build'} ${file}: must not contain "${gone}"`);
      }
    }
  }
});


test('pages and modules ask for every asset with one build version, so a cache never mixes two builds', () => {
  for (const b of [preview, main]) {
    const versions = new Set();
    for (const f of builtFiles(b.out).filter((f) => f.endsWith('.html') || /^assets\/[\w.-]+\.js$/.test(f))) {
      for (const m of read(b, f).matchAll(/["'](?:\/assets\/|\.\/)([\w.-]+\.(?:js|css))(?:\?v=([0-9a-f]{10}))?["']/g)) {
        assert.ok(m[2], `${f}: ${m[1]} has no ?v=`);
        versions.add(m[2]);
      }
    }
    assert.equal(versions.size, 1, `one version per build, got ${[...versions]}`);
  }
});
