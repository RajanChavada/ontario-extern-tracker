// Honesty lint over every HTML and JSON file of a preview build (architecture 15). The rules come from
// shared/contract.json ("honesty") and from the feed the build wrote, so the pages are checked against the data.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { buildSite, builtFiles } from './helpers/builds.mjs';
import { displayState } from '../assets/logic.js';
import { checkedShort } from '../assets/render.js';

const root = new URL('../', import.meta.url).pathname;
const contract = JSON.parse(readFileSync(root + 'shared/contract.json', 'utf8'));
const data = JSON.parse(readFileSync(root + 'data/hospitals.json', 'utf8'));
const L = contract.feed.labels;
const plusDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
// The day the open postings were last checked. A refresh can re-read only closed or program pages on a later
// day, so the newest date in the whole file is not always a day on which the open postings are fresh.
const lastCheck = data.entries.filter((e) => e.posting_type.startsWith('open')).map((e) => e.last_verified).sort().pop();

// Three days in the life of the same data: fresh, stale (checked 3 days ago) and too old to call open (9 days).
const fresh = buildSite({ mode: 'preview', today: lastCheck });
const stale = buildSite({ mode: 'preview', today: plusDays(lastCheck, 3) });
const old = buildSite({ mode: 'preview', today: plusDays(lastCheck, 9) });
after(() => { for (const b of [fresh, stale, old]) rmSync(b.out, { recursive: true, force: true }); });

const read = (b, f) => readFileSync(join(b.out, f), 'utf8');
const plain = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
const feedOf = (b) => JSON.parse(read(b, 'feed/v1/postings.json'));
const view = (b) => { const feed = feedOf(b); return feed.postings.map((p) => { const h = feed.hospitals.find((x) => x.id === p.hospital_id); return { p, h, st: displayState(p, h, feed.as_of, feed.stale_after_days), feed }; }); };
const tableRow = (html, id) => (html.match(new RegExp(`<tr[^>]*data-posting="${id}"[\\s\\S]*?</tr>`)) || [''])[0];
const phoneRow = (html, id) => (html.match(new RegExp(`<a class="mrow[^"]*" href="/p/${id}"[\\s\\S]*?</a>`)) || [''])[0];

test('the three builds work', () => { for (const b of [fresh, stale, old]) assert.equal(b.code, 0, b.stderr); });

test('no forbidden wording in any HTML or JSON file, once the approved phrases are taken out', () => {
  const forbidden = contract.honesty.forbidden.map((p) => new RegExp(p, 'i'));
  for (const file of builtFiles(fresh.out).filter((f) => /\.(html|json)$/.test(f))) {
    let text = file.endsWith('.html') ? plain(read(fresh, file)) : read(fresh, file);
    for (const phrase of contract.honesty.allowed) text = text.split(phrase).join(' ');
    for (const re of forbidden) {
      const hit = text.match(re);
      assert.equal(hit, null, `${file}: "${hit && text.slice(Math.max(0, hit.index - 40), hit.index + 60)}" matches ${re}`);
    }
  }
});

test('a talent pool is never labelled a vacancy, an open position or an opening', () => {
  const pools = view(fresh).filter((r) => r.p.type === 'talent_pool' && r.st.status === 'open');
  assert.ok(pools.length > 0, 'the data has an open talent pool to check');
  const home = read(fresh, 'index.html');
  const poolsGroup = home.match(/<section class="grp" data-group="pools">[\s\S]*?<\/section>/)[0];
  for (const { p } of pools) {
    for (const row of [tableRow(home, p.id), phoneRow(home, p.id)]) {
      assert.ok(row && poolsGroup.includes(row), `${p.id}: listed under talent pools`);
      const label = plain(row).split(p.title).join(' ').toLowerCase();
      for (const word of contract.honesty.talentPoolNever) assert.equal(label.includes(word), false, `${p.id}: the row says "${word}"`);
    }
    const page = read(fresh, `p/${p.id}.html`);
    assert.match(page, new RegExp(`<span class="badge pool">${L.types.talent_pool}</span>`));
    assert.equal(page.includes(L.types.vacancy), false, `${p.id}: the page calls a pool a posted vacancy`);
    assert.ok(plain(page).includes(L.poolBoxTitle), `${p.id}: the page says it is a pool`);
  }
  assert.match(plain(poolsGroup), /Pool/);
  assert.ok(plain(poolsGroup).includes(L.poolWebNote));
});

test('every posting shows a last-checked stamp, in its row and on its page', () => {
  for (const b of [fresh, stale, old]) {
    const home = read(b, 'index.html');
    for (const { p, feed } of view(b)) {
      const stamp = checkedShort(p.last_checked, feed.as_of);
      assert.ok(stamp, p.id);
      assert.ok(tableRow(home, p.id).includes(`<td class="muted">${stamp}</td>`), `${p.id}: the row has no stamp`);
      assert.match(read(b, `p/${p.id}.html`), /Last checked <b class="navy">[^<]+<\/b>/, `${p.id}: the page has no stamp`);
    }
    assert.match(home, /id="check-line">· [A-Z]/, 'the phone layout has the page-level check line');
  }
});

test('an open posting with a date and no time says "Time not stated"; a typical window never looks like an opening', () => {
  const sample = { ...data, entries: data.entries.map((e) => (e.id === 'humber' ? { ...e, deadline: plusDays(lastCheck, 6) } : e)) };
  const b = buildSite({ mode: 'preview', today: lastCheck, data: sample });
  try {
    assert.equal(b.code, 0, b.stderr);
    const home = read(b, 'index.html');
    const dated = view(b).filter((r) => r.st.showTimeNotStated);
    assert.ok(dated.some((r) => r.p.id === 'humber'));
    for (const { p } of dated) {
      assert.ok(plain(tableRow(home, p.id)).includes(L.timeNotStated), `${p.id}: the row`);
      assert.ok(plain(read(b, `p/${p.id}.html`)).includes(L.timeNotStatedWeb), `${p.id}: the page`);
    }
    for (const e of data.entries.filter((x) => x.posting_type === 'typical_window')) {
      const page = read(b, `p/${e.id}.html`);
      assert.match(tableRow(home, e.id), /data-tags="unconfirmed"/, `${e.id}: listed as not confirmed`);
      assert.doesNotMatch(page, /data-apply|datebox-date|days left/i, `${e.id}: no date, no countdown, no Apply`);
      assert.ok(plain(page).includes(L.statuses.unconfirmed.toUpperCase()), e.id);
    }
  } finally { rmSync(b.out, { recursive: true, force: true }); }
});

test('past fresh_until the stale banner shows; past 7 days nothing is called open', () => {
  const open = view(fresh).filter((r) => r.st.status === 'open').map((r) => r.p.id);
  assert.ok(open.length > 0);
  assert.doesNotMatch(read(fresh, 'index.html'), /class="notice stale"/);
  assert.match(read(stale, 'index.html'), /class="notice stale"/);
  for (const id of open) {
    assert.doesNotMatch(read(fresh, `p/${id}.html`), /class="notice stale"/, id);
    assert.match(read(stale, `p/${id}.html`), /class="notice stale"/, id);
    assert.doesNotMatch(read(stale, `p/${id}.html`), /days? left/, `${id}: day counts are hidden when stale`);
    const late = read(old, `p/${id}.html`);
    assert.doesNotMatch(late, /data-apply/, `${id}: no Apply button on a check older than 7 days`);
    assert.ok(plain(late).includes(L.statuses.unconfirmed.toUpperCase()), `${id}: shown as unconfirmed`);
  }
  assert.equal(view(old).some((r) => r.st.status === 'open'), false);
  assert.doesNotMatch(read(old, 'index.html'), /data-group="(open|pools)"/);
});

test('every Apply link goes to the hospital\'s own posting', () => {
  const rows = view(fresh);
  const urls = new Set(rows.map((r) => r.p.apply_url).filter(Boolean));
  let links = 0;
  for (const file of builtFiles(fresh.out).filter((f) => f.endsWith('.html'))) {
    for (const [, href] of read(fresh, file).matchAll(/<a [^>]*href="([^"]+)"[^>]*data-apply/g)) {
      links += 1;
      const url = href.replace(/&amp;/g, '&');
      assert.ok(urls.has(url), `${file}: ${url} is not a hospital posting in the feed`);
      assert.match(url, /^https:\/\//);
      assert.equal(new URL(url).hostname.endsWith(contract.brand.site), false);
    }
  }
  assert.ok(links >= rows.filter((r) => r.st.status === 'open' && r.p.apply_url).length * 2, 'a link in the list and on the page');
});

test('every questions page has the practice label, the date, "Sourced from" and how the questions were made', () => {
  const Q = contract.questions;
  const index = JSON.parse(read(fresh, 'questions/v1/index.json'));
  const files = builtFiles(fresh.out);
  const pages = files.filter((f) => f === 'questions.html' || f === 'practice.html' || f.startsWith('questions/') && f.endsWith('.html'));
  assert.ok(pages.length > 3);
  for (const file of [...pages, ...index.sets.filter((s) => s.postingId).map((s) => `p/${s.postingId}.html`)]) {
    const text = plain(read(fresh, file));
    for (const need of [Q.label, Q.sourcedFromLead, Q.howMadeLead]) assert.ok(text.includes(need), `${file}: "${need}"`);
    assert.doesNotMatch(text, /\b(reviewed|verified|official)\b/i, file);
  }
  for (const set of index.sets) {
    const file = set.scope === 'posting' ? `p/${set.postingId}.html` : `questions/${set.scope === 'general' ? set.id : set.hospitalId}.html`;
    const text = plain(read(fresh, file));
    // a general set is for every posting, so it carries no season date; the others say when they were made
    if (set.scope !== 'general') assert.match(text, /Generated [A-Z][a-z]{2} \d{1,2}, \d{4}/, `${file}: the generated-on date`);
    else assert.ok(text.includes(contract.questions.howMadeGeneral), `${file}: how a general set was made`);
    for (const source of set.sources) assert.ok(text.includes(source.label), `${file}: source "${source.label}"`);
    for (const q of set.free) assert.ok(text.includes(q.prompt), `${file}: free question ${q.id}`);
    if (set.sample) assert.ok(text.includes(Q.sampleTag), `${file}: the word ${Q.sampleTag}`);
    // locked questions: a count and a category, nothing else
    for (const row of set.locked) assert.ok(text.includes(Q.categories[row.category].locked) || text.includes(`${row.count} `), `${file}: locked ${row.category}`);
  }
});

test('the pass: its name, one payment, and the 14-day web refund line exactly as in the contract on both pass pages', () => {
  // Owner decision, 2026-12-04: full refund within 14 days of a web purchase, then the pass turns off.
  const webRefund = contract.pass.webRefundText.replace('{contactEmail}', contract.brand.contactEmail);
  assert.equal(contract.pass.webRefundText, 'Web purchases are processed by Stripe. Email us at {contactEmail} within 14 days of purchase for a full refund. Your pass turns off when the refund goes through.');
  for (const file of ['pass.html', 'pass/active.html', 'terms.html']) {
    const html = read(fresh, file);
    if (file !== 'terms.html') assert.deepEqual([...html.matchAll(/<span data-refund>([^<]*)<\/span>/g)].map((m) => plain(m[1])), [webRefund], file);
    assert.ok(plain(html).includes(webRefund), file);
    // Apple's sentence is for the iPhone app. No web page cites Apple's policy or says "final".
    assert.doesNotMatch(plain(html), /All sales are final|Apple's refund|refund policy/i, file);
    assert.match(plain(html), /14 days of purchase for a full refund/, file);
    assert.ok(plain(html).includes(contract.pass.name), file);
  }
  const pass = plain(read(fresh, 'pass.html'));
  for (const need of [contract.pass.priceDisplay, contract.pass.keepLine, 'No subscription.', 'no end date', contract.pass.alwaysFreeBadge]) assert.ok(pass.includes(need), need);
  assert.doesNotMatch(pass, /\b(trial|plan|expires?|until)\b/i);
  // the price and the refund sentence are never typed into a hand-written page or a browser module
  for (const file of ['index.html', '404.html', 'what-is-a-clinical-extern-ontario.html', 'assets/pass.js', 'assets/site.js', 'assets/render.js', 'assets/practice.js']) {
    const src = readFileSync(root + file, 'utf8');
    assert.equal(src.includes(contract.pass.priceDisplay) || src.includes('All sales are final'), false, file);
  }
});
