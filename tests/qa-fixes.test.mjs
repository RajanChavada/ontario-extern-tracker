// The QA review fixes (Dec 2026): honest pass copy by place, hospital practice sets, counts from the sets, the
// phone layout, the locked guide, the 14-day web refund line and pages opened from the iPhone app.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { buildSite, builtFiles } from './helpers/builds.mjs';
import { loadQuestionSets, setsForBuild, questionsIndex, questionCounts, validateQuestionSet, loadGuide, FREE_GUIDE_SECTION, lockedGuideIn } from '../scripts/questions.mjs';
import { homeLists, dateLong, stampParts } from '../assets/render.js';
import { configureSite, renderHospitals } from '../scripts/site-pages.mjs';

const root = new URL('../', import.meta.url).pathname;
const contract = JSON.parse(readFileSync(root + 'shared/contract.json', 'utf8'));
const data = JSON.parse(readFileSync(root + 'data/hospitals.json', 'utf8'));
const W = contract.web;
const plusDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };

const preview = buildSite({ mode: 'preview' });
const main = buildSite({ mode: 'main' });
const scratch = mkdtempSync(join(tmpdir(), 'ei-qa-'));
after(() => { for (const b of [preview, main]) rmSync(b.out, { recursive: true, force: true }); rmSync(scratch, { recursive: true, force: true }); });

const read = (b, f) => readFileSync(join(b.out, f), 'utf8');
const plain = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
const html = (b) => builtFiles(b.out).filter((f) => f.endsWith('.html'));
const feed = () => JSON.parse(read(preview, 'feed/v1/postings.json'));
const index = () => JSON.parse(read(preview, 'questions/v1/index.json'));

test('the builds work', () => { for (const b of [preview, main]) assert.equal(b.code, 0, b.stderr); });

test('the 16 hospital sets are valid: published, 10 questions, 4 free, 2 or more https sources, never "actual questions"', () => {
  const dir = root + 'content/questions/hospital/';
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, 16);
  const ids = new Set(feed().hospitals.map((h) => h.id));
  const covered = new Set();
  for (const f of files) {
    const set = JSON.parse(readFileSync(dir + f, 'utf8'));
    assert.deepEqual(validateQuestionSet(set), [], f);
    assert.equal(set.status, 'published', f);
    assert.equal(set.scope, 'hospital', f);
    assert.ok(ids.has(set.hospitalId), `${f}: ${set.hospitalId} is a hospital in the feed`);
    covered.add(set.hospitalId);
    assert.equal(set.questions.length, 10, f);
    assert.equal(set.questions.filter((q) => q.free).length, 4, f);
    assert.ok(set.sources.filter((s) => /^https:\/\//.test(s.url)).length >= 2, `${f}: at least 2 https sources`);
    const words = JSON.stringify(set).replace(/not the hospital's actual questions/gi, '');
    assert.doesNotMatch(words, /actual (interview )?questions|real interview questions|official questions/i, f);
  }
  assert.equal(covered.size, 16, 'one set for each hospital');
});

test('counts come from the sets: 23 sets, 230 questions, 4 free in each, 92 free', () => {
  const published = setsForBuild(loadQuestionSets(), 'main');
  const counts = questionCounts(questionsIndex(published).sets);
  assert.deepEqual(counts, { sets: 23, total: 230, free: 92, locked: 138, freeEach: 4 });
  // the preview shows the same counts: sample sets are not counted
  assert.deepEqual(questionCounts(index().sets), counts);
  const general = questionCounts(index().sets.filter((s) => s.scope === 'general'));
  const pass = plain(read(preview, 'pass.html'));
  assert.ok(pass.includes(`${counts.sets} practice sets, ${counts.total} questions with answer tips, and the ${loadGuide().sections.length}-part interview guide. ${counts.free} questions are free to read now.`), 'the Look inside counts');
  assert.ok(pass.includes(`${counts.freeEach} free questions in every set`));
  assert.ok(plain(read(preview, 'index.html')).includes(`${counts.free} free practice questions with answer tips, in ${counts.sets} sets.`), 'the home practice block');
  assert.ok(plain(read(preview, 'questions.html')).includes(`${general.sets} sets, ${general.total} questions, ${general.free} free to read`), 'the general sets line');
  assert.ok(read(preview, 'llms.txt').includes(`${counts.sets} practice sets, ${counts.total} questions, ${counts.freeEach} free in every set (${counts.free} free in all)`), 'llms.txt');
  assert.equal(read(main, 'llms.txt').includes('/questions'), false, 'a main build has no practice page to list');
  for (const h of feed().hospitals) assert.ok(read(preview, 'sitemap.xml').includes(`/questions/${h.id}</loc>`), `sitemap: ${h.id}`);
  // the old fixed counts and "up to 5 per set" are gone from the web copy
  assert.doesNotMatch(JSON.stringify({ ...W, app: null }), /Up to 5 per set|\b70 (practice )?questions|\b28 (free|practice)/i);
});

test('no "not generated yet" or "no practice questions yet" wording in any built file, main or preview', () => {
  for (const b of [preview, main]) {
    for (const f of builtFiles(b.out).filter((x) => /\.(html|js|json|txt)$/.test(x))) {
      assert.doesNotMatch(read(b, f), /not generated yet|no practice questions (for [^"<]+ )?yet/i, f);
    }
  }
});

test('every hospital page, every posting card and the index link all 7 general sets; the index leads with them', () => {
  const general = index().sets.filter((s) => s.scope === 'general');
  assert.equal(general.length, 7);
  const linksAll = (f) => { const page = read(preview, f); for (const s of general) assert.ok(page.includes(`href="/questions/${s.id}"`), `${f}: ${s.id}`); };
  for (const h of feed().hospitals) {
    linksAll(`questions/${h.id}.html`);
    assert.ok(read(preview, `questions/${h.id}.html`).includes('href="/pass?from=question_end"'), `${h.id}: the pass button`);
  }
  for (const p of feed().postings) {
    const page = read(preview, `p/${p.id}.html`);
    const set = index().sets.find((s) => s.postingId === p.id);
    if (set) assert.ok(page.includes('href="/questions#general-sets"'), `${p.id}: the phone card links the general sets`);
    linksAll(`p/${p.id}.html`);
    assert.ok(page.includes('href="/pass?from=posting_card"'), `${p.id}: Get the pass`);
  }
  linksAll('questions.html');
  const q = read(preview, 'questions.html');
  assert.match(q, new RegExp(`<h1 class="w-h1">${W.questionsIndexTitle}</h1>`));
  assert.ok(q.indexOf('id="general-sets"') < q.indexOf(W.hospitalSetsTitle), 'general sets first');
  for (const h of feed().hospitals) assert.ok(q.includes(`href="/questions/${h.id}"`), `index lists ${h.id}`);
});

test('phones: the signup form comes right after the live lists, closed lists fold, notes show, Menu jumps to the footer nav', () => {
  const home = read(preview, 'index.html');
  const results = home.slice(home.indexOf('id="results"'));
  const form = results.indexOf('data-signup="web-mobile"');
  assert.ok(form > 0, 'the phone form is inside the lists');
  assert.ok(form > results.lastIndexOf('data-group="open"') && form > Math.max(results.indexOf('data-group="pools"'), 0), 'after Open postings and Talent pools');
  // Audit F28: the closed and unconfirmed groups fold into one "Not open right now", at every width.
  const fold = results.indexOf('<details class="notopen"');
  for (const key of ['closed', 'unconfirmed']) {
    const at = results.indexOf(`data-group="${key}"`);
    if (at < 0) continue;
    assert.ok(form < fold && fold < at, `${key}: folded, after the phone form`);
    const section = results.slice(at, results.indexOf('</section>', at));
    assert.doesNotMatch(section, /<details/, `${key}: no second fold`);
    assert.match(section, /<table class="w-table quiet">/, `${key}: the desktop table is in the fold`);
  }
  assert.doesNotMatch(results.slice(fold, results.indexOf('>', fold)), /\sopen/, 'closed by default');
  const css = readFileSync(root + 'assets/styles.css', 'utf8');
  const phoneCss = css.slice(0, css.indexOf('@media (min-width: 861px)'));
  assert.doesNotMatch(phoneCss, /[^-\w]\.grp-note[^{]*\{\s*display:\s*none/, 'the pool and not-confirmed notes show on phones');
  assert.ok(home.includes(contract.feed.labels.poolWebNote));
  for (const f of html(preview)) {
    const page = read(preview, f);
    assert.ok(page.includes('<a class="tlink menu-link" href="#foot-nav">Menu</a>') && page.includes('id="foot-nav"'), `${f}: Menu`);
  }
  // Add to calendar is not desktop-only any more
  for (const p of feed().postings) { const page = read(preview, `p/${p.id}.html`); if (page.includes('href="/cal/')) assert.match(page, /<a class="link" href="\/cal\/[a-z0-9-]+\.ics">Add to calendar<\/a>/, p.id); }
  // the home page offers free practice before the pass card
  assert.ok(home.indexOf(W.homePracticeButton) > 0 && home.indexOf(W.homePracticeButton) < home.indexOf(contract.pass.title), 'practice before the pass card');
});

test('"Email alerts" lands on a signup form; posting pages link to it', () => {
  const email = read(preview, 'email.html');
  assert.ok(email.indexOf('data-signup="web-email"') < email.indexOf(contract.email.consentPageCards[0].title), 'the form is above the explainer');
  assert.doesNotMatch(email, /<span class="chk" aria-hidden="true"><\/span>/, 'no sample checkbox');
  for (const p of feed().postings) assert.ok(read(preview, `p/${p.id}.html`).includes(`href="/email">${W.postingEmailLink}</a>`), p.id);
});

test('copy by place: no "both places", "Add email" or web sign-in copy while auth.webAccountsOpen is false', () => {
  assert.equal(contract.auth.webAccountsOpen, false);
  const banned = [contract.pass.bothPlacesLead, contract.pass.bothPlaces, W.onePassBoth, W.appTitle, W.appBuyerTitle, 'Add email', contract.pass.buttons.signInWebBuyer, 'on this website and in the iPhone app', 'opens both'];
  for (const b of [preview, main]) for (const f of html(b)) for (const words of banned) assert.equal(plain(read(b, f)).includes(words), false, `${f}: "${words}"`);
  // saves, the day-before reminder and tracker stages are iPhone features: no web page offers them as the pass or as free web features
  for (const f of ['pass.html', 'pass/active.html', 'index.html', 'questions/mackenzie-health.html']) assert.doesNotMatch(plain(read(preview, f)), /tracker stages|day-before|\bsaves\b/i, f);
  assert.ok(plain(read(preview, 'pass.html')).includes(contract.pass.webOnlyLine));
  // and once web accounts open, the copy comes back
  const open = { ...contract, auth: { ...contract.auth, webAccountsOpen: true } };
  writeFileSync(join(scratch, 'contract.json'), JSON.stringify(open));
  const b = buildSite({ mode: 'preview', extraEnv: { ET_CONTRACT: join(scratch, 'contract.json') } });
  try {
    assert.equal(b.code, 0, b.stderr);
    assert.ok(plain(read(b, 'pass.html')).includes(contract.pass.bothPlacesLead));
    assert.ok(plain(read(b, 'sign-in.html')).includes(W.appBuyerTitle));
  } finally { rmSync(b.out, { recursive: true, force: true }); }
});

test('the 14-day web refund line is on the terms page, and the browser copy carries no app-only sentence', () => {
  for (const b of [preview, main]) for (const f of builtFiles(b.out).filter((x) => /\.(html|js|txt)$/.test(x))) assert.equal(read(b, f).includes('All sales are final'), false, f);
  assert.ok(plain(read(preview, 'terms.html')).includes(contract.pass.webRefundText.replace('{contactEmail}', contract.brand.contactEmail)));
});

test('/guide: the 9 headings and one free section for everyone; no other section in any built file', () => {
  const guide = loadGuide();
  assert.equal(guide.sections.length, 9);
  const page = read(preview, 'guide.html');
  const toc = page.match(/<ol class="w-list guide-toc mt16">[\s\S]*?<\/ol>/)[0];
  for (const s of guide.sections) assert.ok(toc.includes(s.heading.replace(/&/g, '&amp;')), s.heading);
  const free = guide.sections.find((s) => s.id === FREE_GUIDE_SECTION);
  assert.equal(free.heading, 'Before the interview');
  for (const b of free.blocks) for (const t of b.list || [b.text]) assert.ok(plain(page).includes(t), `free: ${t.slice(0, 30)}`);
  // the buttons: the pass first, sign-in second
  const buttons = page.match(/<p class="row gap12 mt12" id="guide-locked" hidden>([\s\S]*?)<\/p>/)[1];
  assert.ok(buttons.indexOf('/pass?from=guide') < buttons.indexOf('/sign-in?next=/guide'));
  assert.ok(plain(buttons).includes(contract.pass.buttons.seeWeb.replace('{price}', contract.pass.priceDisplay)));
  for (const b of [preview, main]) for (const f of builtFiles(b.out)) assert.deepEqual(lockedGuideIn(read(b, f), guide), [], `${f} holds a locked guide section`);
  // the check really finds a locked section
  const locked = guide.sections.find((s) => s.id !== FREE_GUIDE_SECTION);
  assert.deepEqual(lockedGuideIn(`<p>${(locked.blocks[0].list || [locked.blocks[0].text])[0]}</p>`, guide), [locked.id]);
  // a server error says so, instead of asking to sign in
  const js = readFileSync(root + 'assets/guide.js', 'utf8');
  assert.match(js, /if \(!r\.ok\) \{[\s\S]*?C\.web\.guideError/);
  assert.ok(contract.analytics.passViewedFrom.includes('guide'));
});

test('the pass page: one free question with its tips, the guide headings, a trust line from real sources', () => {
  const page = read(preview, 'pass.html');
  const inside = page.slice(page.indexOf('class="w-card mt16 lookinside"'));
  const general = index().sets.filter((s) => s.scope === 'general');
  const q = general.flatMap((s) => s.free).find((x) => x.tips?.length);
  assert.ok(plain(inside).includes(q.prompt) && q.tips.every((t) => plain(inside).includes(t)), 'a free question with its tips');
  for (const s of loadGuide().sections) assert.ok(inside.includes(s.heading.replace(/&/g, '&amp;')), s.heading);
  assert.ok(plain(page).includes(W.passTrust.replace('{date}', dateLong(index().generated_on))));
  assert.ok(index().sets.some((s) => s.sources.some((x) => /CNO/.test(x.label))), 'the trust line names a source the sets really use');
  assert.doesNotMatch(plain(page), /testimonial|students (bought|love)|★/i);
});

test('pages opened from the iPhone app (?from=app) hide every pass, sign-in and price link', () => {
  for (const b of [preview, main]) for (const f of html(b)) {
    const head = read(b, f).match(/<head>[\s\S]*?<\/head>/)[0];
    assert.match(head, /<script src="\/assets\/appmode\.js\?v=[0-9a-f]{10}"><\/script>/, `${f}: appmode.js`);
    assert.ok(head.indexOf('appmode.js') < head.indexOf('<script type="module"') || !head.includes('<script type="module"'), `${f}: appmode.js first`);
  }
  assert.ok(builtFiles(main.out).includes('assets/appmode.js'));
  const css = readFileSync(root + 'assets/styles.css', 'utf8');
  for (const sel of ['.from-app a[href^="/pass"]', '.from-app a[href^="/sign-in"]', '.from-app [data-nav="pass"]', '.from-app [data-price]', '.from-app [data-pass-cta]']) assert.ok(css.includes(sel), sel);
  // outside /app (the iPhone app's own page), a price is only ever inside a /pass link or a data-price element
  for (const f of html(preview).filter((x) => x !== 'app.html')) {
    const rest = read(preview, f).replace(/^[\s\S]*?<body>/, '').replace(/<script[\s\S]*?<\/script>/g, '')
      .replace(/<a [^>]*href="\/(pass|sign-in)[^"]*"[^>]*>[\s\S]*?<\/a>/g, '')
      .replace(/<form [^>]*data-price[^>]*>[\s\S]*?<\/form>/g, '')
      .replace(/<(p|div|span|button|h3)\b[^>]*\sdata-price[^>]*>[\s\S]*?<\/\1>/g, '');
    assert.equal(rest.includes('CA$'), false, `${f}: a price outside a hidden element`);
  }
  // question pages: the stepper's "+N in the pass" (drawn by questions.js) is a pass mention too (R17; the browser
  // check in scripts/verify/audit.mjs reads the page)
  assert.match(readFileSync(root + 'assets/questions.js', 'utf8'), /<i class="more" data-pass-cta>\$\{esc\(fill\(W\.practiceBarLocked/);
  // the script: ?from=app marks the page and the rest of the tab
  const src = readFileSync(root + 'assets/appmode.js', 'utf8');
  const run = (search, stored = {}) => {
    const classes = new Set();
    const session = { ...stored };
    vm.runInNewContext(src, { URLSearchParams, location: { search }, sessionStorage: { getItem: (k) => session[k] ?? null, setItem: (k, v) => { session[k] = v; } }, document: { documentElement: { classList: { add: (c) => classes.add(c) } } } });
    return { on: classes.has('from-app'), session };
  };
  const first = run('?from=app');
  assert.equal(first.on, true);
  assert.equal(run('', first.session).on, true, 'the next page in the same tab');
  assert.equal(run('').on, false, 'a normal visit');
  assert.equal(run('?from=home_card').on, false);
});

test('an open posting with no posted closing date says so; a talent pool keeps its own label', () => {
  const f = feed();
  const open = f.postings.find((p) => p.status === 'open' && p.type !== 'talent_pool') || f.postings[0];
  const pool = f.postings.find((p) => p.type === 'talent_pool');
  const changed = { ...f, postings: f.postings.map((p) => (p.id === open.id ? { ...p, type: 'vacancy', status: 'open', closes_on: null, closes_at: null } : p)) };
  const out = homeLists(changed, f.as_of, contract);
  const row = out.match(new RegExp(`<tr[^>]*data-posting="${open.id}"[\\s\\S]*?</tr>`));
  if (row) assert.ok(row[0].includes(contract.feed.labels.closingNotPosted), 'the table row');
  if (pool) assert.equal((out.match(new RegExp(`<tr[^>]*data-posting="${pool.id}"[\\s\\S]*?</tr>`)) || [''])[0].includes(contract.feed.labels.closingNotPosted), false, 'the pool row');
});

test('no open postings: an honest message with the real oldest check, and where to go next', () => {
  const day = plusDays(data.dataset_checked, 9); // every check is too old to call anything open
  const b = buildSite({ mode: 'preview', today: day });
  try {
    assert.equal(b.code, 0, b.stderr);
    const f = JSON.parse(read(b, 'feed/v1/postings.json'));
    const home = read(b, 'index.html');
    const want = W.noOpen.replace('{count}', f.hospitals.length).replace('{date}', dateLong(stampParts(f.oldest_check).day));
    assert.ok(plain(home).includes(want), want);
    assert.match(home, /class="notice none-open"[\s\S]*?href="\/email"[\s\S]*?href="\/questions#general-sets"/);
    assert.doesNotMatch(plain(home.match(/class="notice none-open"[\s\S]*?<\/p>/)[0]), /today/i);
  } finally { rmSync(b.out, { recursive: true, force: true }); }
});

test('/hospitals: a hospital with no listing does not break the page, and phone rows go to its practice page', () => {
  const f = feed();
  const extra = { ...f.hospitals[0], id: 'no-listings', name: 'No Listings Hospital', short_name: 'No Listings' };
  configureSite({ contract, feed: f, build: { flags: {} }, today: f.as_of });
  const page = renderHospitals({ feed: { ...f, hospitals: [...f.hospitals, extra] }, today: f.as_of, contract, flags: {} });
  assert.match(page, /<div class="mrow"><span class="t">No Listings Hospital/);
  for (const h of f.hospitals) assert.ok(read(preview, 'hospitals.html').includes(`<a class="mrow" href="/questions/${h.id}">`), h.id);
});

test('the app card on main: one line, no price, and no pass link or page', () => {
  const home = read(main, 'index.html');
  assert.ok(plain(home).includes(W.app.cardLine));
  assert.equal(home.includes(contract.pass.priceDisplay), false);
  assert.equal(builtFiles(main.out).some((f) => /^(pass|guide|sign-in)(\.html|\/)/.test(f)), false);
});
