// The UI/UX audit's static checks (docs/product/audit-2026-12-04.md, column Check = S), one test per row, named
// by its ID. They read a launch build: main with the flags on, which is what production serves.
// A row whose owner has not shipped is a todo, so a failure there does not fail npm test. Shipping a row means
// deleting its line from TODO. AUDIT_STRICT=1 ignores TODO and runs every row as a real test.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync, rmSync } from 'node:fs';
import { join, posix } from 'node:path';
import vm from 'node:vm';
import { buildSite, builtFiles } from './helpers/builds.mjs';
import { viewRows, fill, dateLong } from '../assets/render.js';
import { ZONES } from '../assets/analytics.js';
import { QUESTIONS_INDEX_PATH, loadGuide, guideOutline } from '../scripts/questions.mjs';

const TODO = {};
const row = (name, fn) => {
  const owner = TODO[name.split(' ')[0]];
  test(name, owner && !process.env.AUDIT_STRICT ? { todo: `agent ${owner}` } : {}, fn);
};

const root = new URL('../', import.meta.url).pathname;
const C = JSON.parse(readFileSync(root + 'shared/contract.json', 'utf8'));
const site = buildSite({ mode: 'launch' });
const heat = buildSite({ mode: 'launch', extraEnv: { EI_HEATMAP: '1', POSTHOG_KEY: 'phc_audit_test' } });
const umami = buildSite({ mode: 'launch', extraEnv: { UMAMI_WEBSITE_ID: '00000000-0000-4000-8000-000000000000' } });
after(() => { for (const b of [site, heat, umami]) rmSync(b.out, { recursive: true, force: true }); });
assert.equal(site.code, 0, site.stderr);

const read = (f, b = site) => readFileSync(join(b.out, f), 'utf8');
const pages = builtFiles(site.out).filter((f) => f.endsWith('.html'));
const plain = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ');
const mainOf = (html) => (html.match(/<main[^>]*>([\s\S]*)<\/main>/) || ['', ''])[1];
const VOID = new Set(['input', 'img', 'br', 'hr', 'meta', 'link', 'source']);
/** The outermost elements whose opening tag matches `open`, each as its whole HTML. */
function elements(html, open) {
  const out = [];
  let from = 0;
  for (const m of html.matchAll(new RegExp(open.source, 'g'))) {
    if (m.index < from) continue;
    const tag = m[0].match(/^<(\w+)/)[1].toLowerCase();
    let end = m.index + m[0].length;
    if (!VOID.has(tag)) {
      const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
      re.lastIndex = m.index;
      let depth = 0;
      for (let x; (x = re.exec(html));) { depth += x[1] ? -1 : 1; if (!depth) { end = re.lastIndex; break; } }
    }
    out.push(html.slice(m.index, end));
    from = end;
  }
  return out;
}
const without = (html, open) => elements(html, open).reduce((rest, el) => rest.split(el).join(''), html);
const noDigitAround = (n) => new RegExp(`(?<![\\d.$])${n}(?![\\d.])`);

const feed = JSON.parse(read('feed/v1/postings.json'));
const groups = viewRows(feed, feed.as_of);
const questions = JSON.parse(read(QUESTIONS_INDEX_PATH));
const general = questions.sets.filter((s) => s.scope === 'general');
const questionPages = pages.filter((f) => f.startsWith('questions/'));
const quietIds = [...groups.closed, ...groups.unconfirmed].map((r) => r.p.id);
// A reveal container: a <details>, or any element marked data-reveal.
const REVEAL = /<details\b[^>]*>|<\w+\b[^>]*\bdata-reveal\b[^>]*>/;

row('F3 every Apply and "Hospital page" link opens a new tab with rel noopener', () => {
  const seen = { apply: 0, hospital: 0 };
  for (const f of pages) {
    for (const a of read(f).match(/<a\b[^>]*>[\s\S]*?<\/a>/g) || []) {
      const tag = a.match(/^<a\b[^>]*>/)[0];
      const kind = /\bdata-apply\b/.test(tag) ? 'apply' : plain(a).includes(C.web.hospitalPage) ? 'hospital' : '';
      if (!kind) continue;
      seen[kind] += 1;
      assert.match(tag, /\btarget="_blank"/, `${f}: ${tag}`);
      assert.match(tag, /\brel="[^"]*\bnoopener\b/, `${f}: ${tag}`);
    }
  }
  assert.ok(seen.apply && seen.hospital, `the build has both kinds of link: ${JSON.stringify(seen)}`);
});

row('F11 a filter chip with 0 results is disabled', () => {
  const chips = read('index.html').match(/<button\b[^>]*class="chip\b[^>]*>[^<]*/g) || [];
  const zero = chips.filter((c) => /\s0$/.test(plain(c).trim()));
  assert.ok(zero.length, `the launch home has a chip at 0: ${chips.map((c) => plain(c).trim()).join(', ')}`);
  for (const chip of zero) assert.match(chip, /\sdisabled[\s>=]/, chip);
});

row('F12 every allow-listed event is sent from somewhere in assets/', () => {
  const src = readFileSync(root + 'assets/analytics.js', 'utf8');
  const block = src.match(/const ALLOWED = \{([\s\S]*?)\n\};/)[1];
  const names = [...block.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
  const code = readdirSync(root + 'assets').filter((f) => f.endsWith('.js')).map((f) => readFileSync(root + 'assets/' + f, 'utf8')).join('\n').replace(block, '');
  assert.deepEqual(names.filter((n) => !new RegExp(`['"\`]${n}['"\`]`).test(code)), [], 'events with no call site');
});

row('F13 each pass "from" value belongs to exactly one placement', () => {
  // A placement: the page template plus the link's class and id.
  const template = (f) => (f.startsWith('p/') ? 'p/*' : f.startsWith('questions/general-') ? 'questions/general'
    : f.startsWith('questions/') ? 'questions/hospital' : f.startsWith('guides/') ? 'guides/*' : f);
  const where = new Map();
  for (const f of pages) {
    for (const [tag, from] of read(f).matchAll(/<a\b[^>]*href="\/pass\?from=([\w-]+)[^>]*>/g)) {
      const place = `${template(f)} .${tag.match(/class="([^"]*)"/)?.[1] ?? ''} #${tag.match(/\bid="([^"]*)"/)?.[1] ?? ''}`;
      where.set(from, new Set([...(where.get(from) || []), place]));
    }
  }
  assert.ok(where.size, 'the launch build has pass links');
  assert.deepEqual([...where].filter(([, s]) => s.size > 1).map(([from, s]) => `${from}: ${[...s].join(' | ')}`), []);
});

row('F16 the favicon is the yellow mascot, not a letter', () => {
  const svg = read('favicon.svg');
  assert.match(svg, /#FFD60A/i);
  assert.doesNotMatch(svg, /<text\b/);
});

row('F17 every page has an icon, apple-touch-icon, manifest, theme-color and a 1200x630 og:image', () => {
  const exists = (url) => existsSync(join(site.out, new URL(url, 'https://x.invalid').pathname.replace(/^\//, '')));
  for (const f of pages) {
    const head = read(f).match(/<head>[\s\S]*?<\/head>/)[0];
    const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
    const link = (rel) => (head.match(/<link\b[^>]*>/g) || []).map((t) => ({ rel: attr(t, 'rel'), href: attr(t, 'href') })).find((l) => l.rel === rel);
    for (const rel of ['icon', 'apple-touch-icon', 'manifest']) {
      assert.ok(link(rel)?.href, `${f}: no <link rel="${rel}">`);
      assert.ok(exists(link(rel).href), `${f}: ${link(rel).href} is not in the build`);
    }
    assert.match(head, /<meta name="theme-color" content="[^"]+">/, `${f}: theme-color`);
    const og = head.match(/<meta property="og:image" content="([^"]+)">/)?.[1];
    assert.ok(og && exists(og), `${f}: og:image ${og ?? 'missing'}`);
    const png = readFileSync(join(site.out, new URL(og, 'https://x.invalid').pathname.slice(1)));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], `${f}: og:image must be a 1200x630 PNG`);
  }
  JSON.parse(read(new URL((read('index.html').match(/<link\b[^>]*rel="manifest"[^>]*href="([^"]+)"/) || [])[1] || '/missing', 'https://x.invalid').pathname.slice(1)));
});

row('F18 the header logo file is 7 KB or less', () => {
  const src = read('index.html').match(/<header\b[\s\S]*?<img\b[^>]*src="\/([^"]+)"/)[1];
  assert.ok(statSync(join(site.out, src)).size <= 7 * 1024, `${src} is ${statSync(join(site.out, src)).size} bytes`);
});

row('F28 home folds the closed and unconfirmed postings into one details', () => {
  const home = read('index.html');
  const holding = elements(home, /<details\b[^>]*>/).filter((d) => quietIds.some((id) => d.includes(`href="/p/${id}"`)));
  assert.equal(holding.length, 1, 'one <details> holds them');
  for (const id of quietIds) assert.ok(holding[0].includes(`href="/p/${id}"`), `${id} is in it`);
  const rest = without(home, /<details\b[^>]*>/);
  assert.deepEqual(quietIds.filter((id) => rest.includes(`href="/p/${id}"`)), [], 'and nowhere else on the page');
});

row('F30 closed and unconfirmed posting pages: a signup form holds the yellow button, no yellow pass button', () => {
  for (const id of quietIds) {
    const main = mainOf(read(`p/${id}.html`));
    const forms = elements(main, /<form\b[^>]*\bdata-signup\b[^>]*>/);
    assert.ok(forms.some((form) => /class="[^"]*\bbtn\b[^"]*\bprimary\b/.test(form)), `${id}: a signup form with the yellow button`);
    assert.doesNotMatch(without(main, /<form\b[^>]*\bdata-signup\b[^>]*>/), /class="[^"]*\bbtn\b[^"]*\bprimary\b/, `${id}: no other yellow button`);
  }
});

row('F32 every guide page has a signup form', () => {
  const guides = pages.filter((f) => f.startsWith('guides/') || f === 'what-is-a-clinical-extern-ontario.html');
  assert.ok(guides.length >= 2);
  for (const f of guides) assert.match(read(f), /<form\b[^>]*\bdata-signup\b/, f);
});

row('F33 /email says what you get before the consent cards', () => {
  const text = plain(mainOf(read('email.html')));
  const get = text.indexOf(C.web.whatYoullGetTitle);
  assert.ok(get > -1 && get < text.indexOf(C.email.consentPageTitle), `"${C.web.whatYoullGetTitle}" comes before "${C.email.consentPageTitle}"`);
});

row('F34 /hospitals links each open count; posting pages list other open postings', () => {
  const live = [...groups.open, ...groups.pools];
  const rows = mainOf(read('hospitals.html')).match(/<tr>[\s\S]*?<\/tr>/g) || [];
  for (const h of feed.hospitals) {
    const n = live.filter((r) => r.h.id === h.id).length;
    if (!n) continue;
    const tr = rows.find((r) => plain(r).includes(h.name));
    const links = (tr.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) || []).filter((a) => !a.includes('href="/questions/'));
    assert.ok(links.some((a) => noDigitAround(n).test(plain(a))), `${h.name}: its ${n} open is a link`);
  }
  for (const p of feed.postings) {
    const main = mainOf(read(`p/${p.id}.html`));
    assert.ok(live.some((r) => r.p.id !== p.id && main.includes(`href="/p/${r.p.id}"`)), `p/${p.id}: links another open posting`);
  }
});

row('F35 every pass card shows the locked total and the guide part count, from the data', () => {
  const locked = questions.sets.reduce((n, s) => n + s.locked.reduce((m, r) => m + r.count, 0), 0);
  const parts = guideOutline(loadGuide()).sections.length;
  let cards = 0;
  for (const f of pages) {
    for (const card of elements(read(f), /<div\b[^>]*class="[^"]*\bpasscard\b[^"]*"[^>]*>/)) {
      if (!card.includes('/pass?from=')) continue;
      cards += 1;
      assert.match(plain(card), noDigitAround(locked), `${f}: a pass card without ${locked} (locked questions)`);
      assert.match(plain(card), noDigitAround(parts), `${f}: a pass card without ${parts} (guide parts)`);
    }
  }
  assert.ok(cards, 'the launch build has pass cards');
});

row('F36 /pass links the free part of the guide', () => {
  assert.match(mainOf(read('pass.html')), /href="\/guide[#"]/);
});

row('F37 a next-step line under Buy says the email code comes before Stripe', () => {
  const pass = read('pass.html');
  const line = plain((pass.slice(pass.indexOf('id="buy"')).match(/<\/button>\s*<p\b[^>]*>[\s\S]*?<\/p>/) || [''])[0]);
  const code = line.search(/\bcode\b/i);
  const stripe = line.search(/stripe/i);
  assert.ok(code > -1 && (stripe === -1 || code < stripe), `the line under Buy: "${line.trim()}"`);
});

row('F39 free answers sit inside reveal containers', () => {
  let answers = 0;
  for (const f of [...questionPages, ...pages.filter((p) => p.startsWith('p/'))]) {
    const main = mainOf(read(f));
    answers += plain(main).split(C.questions.tipsLead).length - 1;
    assert.ok(!plain(without(main, REVEAL)).includes(C.questions.tipsLead), `${f}: an answer outside a reveal container`);
  }
  assert.ok(answers, 'the build has free answers');
});

row('F40 source links sit in one details.about per question page; per-question source is plain text', () => {
  for (const f of ['questions.html', ...questionPages]) {
    const main = mainOf(read(f));
    const about = /<details\b[^>]*class="[^"]*\babout\b[^"]*"[^>]*>/;
    assert.equal(elements(main, about).length, 1, `${f}: one details.about`);
    assert.doesNotMatch(without(main, about), /<a\b[^>]*href="https?:/, `${f}: a source link outside details.about`);
  }
});

row('F42 /questions lists hospitals alphabetically', () => {
  const lead = C.web.questionsFor.split('{hospital}')[0];
  // A hospital's name: the link's text, or its first element's text when the whole tile is the link.
  const name = (inner) => plain(inner.match(/^\s*<(\w+)\b[^>]*>([\s\S]*?)<\/\1>/)?.[2] ?? inner).trim().replace(lead, '');
  const names = [...mainOf(read('questions.html')).matchAll(/<a\b[^>]*href="\/questions\/(?!general-)[^"]+"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => name(m[1]));
  assert.ok(names.length >= feed.hospitals.length, `${names.length} hospital links`);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
});

row('F44 no build-rule wording on a page; no sets table when a hospital has 1 set', () => {
  for (const f of pages) assert.doesNotMatch(plain(read(f)), /\b(count and category|category and count) only\b/i, f);
  for (const h of feed.hospitals) {
    if (questions.sets.filter((s) => s.hospitalId === h.id).length !== 1) continue;
    assert.doesNotMatch(read(`questions/${h.id}.html`), /<table\b[^>]*class="[^"]*\bsets\b/, `questions/${h.id}: a 1-row sets table`);
  }
});

row('F45 each general set page links the next free set', () => {
  general.forEach((s, i) => {
    const main = mainOf(read(`questions/${s.id}.html`));
    const next = general[i + 1] ?? general.find((o) => o.id !== s.id);
    assert.ok(main.includes(`href="/questions/${next.id}"`), `${s.id} links ${next.id}`);
  });
});

row('F46 one pass link per question page, after the free questions', () => {
  for (const f of questionPages) {
    const main = mainOf(read(f));
    const id = f.slice('questions/'.length, -'.html'.length);
    const free = questions.sets.filter((s) => s.id === id || s.hospitalId === id).flatMap((s) => s.free.map((q) => q.prompt));
    const pass = [...main.matchAll(/href="\/pass\b/g)];
    assert.equal(pass.length, 1, `${f}: ${pass.length} links to /pass`);
    const last = Math.max(...free.map((p) => main.lastIndexOf(p.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'))));
    assert.ok(free.length && pass[0].index > last, `${f}: the pass link comes after the free questions`);
  }
});

row('F47 general set pages show the generated date', () => {
  for (const s of general) assert.ok(plain(read(`questions/${s.id}.html`)).includes(fill(C.web.generatedOn, { date: dateLong(s.generatedOn) })), s.id);
});

row('F49 every interactive element sits inside a named data-zone', () => {
  const outside = [];
  for (const f of pages) {
    const body = read(f).match(/<body[^>]*>([\s\S]*)<\/body>/)[1];
    for (const [, zone] of body.matchAll(/\bdata-zone="([^"]*)"/g)) assert.ok(ZONES.includes(zone), `${f}: unknown zone "${zone}"`);
    const loose = without(body, /<\w+\b[^>]*\bdata-zone="[^"]*"[^>]*>/).match(/<(a|button|input|select|textarea|summary)\b[^>]*>/g) || [];
    if (loose.length) outside.push(`${f}: ${loose.length} (${loose[0]})`);
  }
  assert.deepEqual(outside, [], 'pages with interactive elements outside a zone');
});

/** Every JS file a page loads: its script tags, then each file's static and dynamic imports. */
function scriptsOf(b, page) {
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file) || !existsSync(join(b.out, file))) return;
    seen.add(file);
    for (const [, spec] of read(file, b).matchAll(/(?:\bfrom|\bimport\s*\(?)\s*['"](\.{1,2}\/[^'"?]+)(?:\?[^'"]*)?['"]/g)) visit(posix.join(posix.dirname(file), spec));
  };
  for (const [, src] of read(page, b).matchAll(/<script\b[^>]*\bsrc="\/([^"?]+)(?:\?[^"]*)?"/g)) visit(src);
  return [...seen];
}

row('F52 heatmap: off by default; with the flag on it loads lazily, cookie-free, inputs masked, never on sign-in, pass or email pages', () => {
  const vendor = (b) => builtFiles(b.out).filter((f) => /\.(html|js|json|txt)$|_headers/.test(f) && /posthog/i.test(read(f, b)));
  assert.deepEqual(vendor(site), [], 'a build without the flag never names the vendor');
  assert.equal(heat.code, 0, heat.stderr);
  assert.match(read('_headers', heat), /Content-Security-Policy:[^\n]*posthog/i, 'the CSP allows the vendor host only with the flag on');
  const heatPages = builtFiles(heat.out).filter((f) => f.endsWith('.html'));
  for (const f of heatPages) assert.doesNotMatch(read(f, heat), /<script\b[^>]*posthog/i, `${f}: the vendor loads from a module, not a tag`);
  const loader = scriptsOf(heat, 'index.html').filter((f) => /posthog/i.test(read(f, heat)));
  assert.ok(loader.length, 'the home page loads the heatmap module');
  for (const f of loader) {
    assert.match(read(f, heat), /persistence\s*:\s*['"]memory['"]/, `${f}: no cookies or storage (persistence: 'memory')`);
    assert.match(read(f, heat), /mask/i, `${f}: inputs masked`);
  }
  for (const f of heatPages.filter((p) => /^(sign-in|pass|email)\b/.test(p))) {
    assert.deepEqual(scriptsOf(heat, f).filter((s) => /posthog/i.test(read(s, heat))), [], `${f} must not load the heatmap`);
  }
});

row('F54 /privacy names every browser storage key; heatmap words only with the flag on', () => {
  const keysIn = (files) => [...new Set(files.flatMap((f) => readFileSync(root + 'assets/' + f, 'utf8').match(/\be[it]_[a-z0-9_]+/g) || []))];
  const js = readdirSync(root + 'assets').filter((f) => f.endsWith('.js'));
  const keys = keysIn(js.filter((f) => f !== 'heatmap.js'));
  assert.ok(keys.includes('et_saved_v1') && keys.includes('et_practice_v1'), keys.join(', '));
  const text = plain(read('privacy.html'));
  assert.deepEqual(keys.filter((k) => !text.includes(k)), [], 'storage keys /privacy does not name');
  assert.doesNotMatch(text, /heatmap|posthog/i, 'no heatmap words without the flag');
  const heatText = plain(read('privacy.html', heat));
  assert.match(heatText, /heatmap/i, 'the heatmap is named with the flag on');
  // heatmap.js ships only with the flag, so its keys are named only then
  assert.deepEqual([...keys, ...keysIn(['heatmap.js'])].filter((k) => !heatText.includes(k)), [], 'storage keys the heatmap build does not name');
});

/** Runs the built heatmap.js with a stand-in browser. Returns the scripts it added and each posthog.init call. */
function runHeatmap({ stored = null, dnt = 'unspecified', hostname = 'ontarioexterns.ca', button = null } = {}) {
  const store = new Map(stored ? [['et_no_heatmap', stored]] : []);
  const added = [];
  const inits = [];
  const window = { requestIdleCallback: (fn) => fn() };
  vm.runInNewContext(read('assets/heatmap.js', heat), {
    window, navigator: { doNotTrack: dnt }, location: { hostname },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    document: { getElementById: (id) => (id === 'heatmap-optout' ? button : null), createElement: () => ({}), head: { appendChild: (el) => added.push(el) } },
  });
  // JSON: objects made inside the vm have its prototypes, which deepEqual would count as a difference
  for (const el of added) { window.posthog = { init: (key, options) => inits.push(JSON.parse(JSON.stringify({ key, options }))) }; el.onload(); }
  return { added, inits, store };
}

row('R1 heatmap: PostHog collects heatmaps only (no autocapture, text and attributes masked, no recording, nothing stored)', () => {
  const { added, inits } = runHeatmap();
  assert.equal(added.length, 1, 'the home page loads PostHog once');
  assert.match(added[0].src, /^https:\/\/us-assets\.i\.posthog\.com\/static\/array\.js$/);
  assert.deepEqual(inits, [{ key: 'phc_audit_test', options: {
    api_host: 'https://us.i.posthog.com', persistence: 'memory', capture_heatmaps: true, autocapture: false, rageclick: false,
    capture_dead_clicks: false, mask_all_text: true, mask_all_element_attributes: true, disable_session_recording: true,
  } }]);
  assert.equal(runHeatmap({ dnt: '1' }).added.length, 0, 'Do Not Track');
  assert.equal(runHeatmap({ hostname: 'extern.pages.dev' }).added.length, 0, 'off the real domain');
});

row('R2 heatmap opt-out: a button on /privacy (flag on only) sets et_no_heatmap, which stops the load; pressing again undoes it', () => {
  assert.equal(runHeatmap({ stored: '1' }).added.length, 0, 'opted out: PostHog never loads');
  const listeners = [];
  const attrs = {};
  const button = { hidden: true, setAttribute: (k, v) => { attrs[k] = v; }, addEventListener: (type, fn) => listeners.push(fn) };
  const { added, store } = runHeatmap({ button });
  assert.equal(added.length, 0, 'the page with the button never loads PostHog');
  assert.equal(button.hidden, false, 'the script shows the button');
  assert.equal(attrs['aria-pressed'], 'false');
  listeners.forEach((fn) => fn());
  assert.equal(store.get('et_no_heatmap'), '1', 'pressed: opted out');
  assert.equal(attrs['aria-pressed'], 'true');
  listeners.forEach((fn) => fn());
  assert.equal(store.has('et_no_heatmap'), false, 'pressed again: heatmaps back on');
  assert.equal(attrs['aria-pressed'], 'false');
  const tag = read('privacy.html', heat).match(/<button\b[^>]*id="heatmap-optout"[^>]*>/)?.[0];
  assert.ok(tag && /\shidden[\s>]/.test(tag), 'the button is in the page, hidden until heatmap.js shows it');
  assert.match(read('privacy.html', heat), /<script type="module" src="\/assets\/heatmap\.js\?v=[0-9a-f]{10}"><\/script>/, '/privacy loads heatmap.js to run it');
  assert.doesNotMatch(read('privacy.html'), /heatmap-optout/, 'no button without the flag');
  assert.match(plain(read('privacy.html', heat)), /PostHog your IP address/, 'says PostHog receives the IP address');
});

row('R3 /privacy: every analytics event is described, and nothing says stored values never reach Umami', () => {
  const block = readFileSync(root + 'assets/analytics.js', 'utf8').match(/const ALLOWED = \{([\s\S]*?)\n\};/)[1];
  const events = [...block.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
  // event -> the words on /privacy that describe it. A new event needs a line here and a sentence there.
  const SAID = {
    filter_used: 'use a filter on the list', posting_click: "open a hospital's posting or apply link", ui_click: 'which area a link or button was clicked in',
    zone_view: 'when an area comes into view', zone_dwell: 'how long it stayed on screen', scroll_depth: 'how far down the page you scrolled',
    rage_click: 'quick repeated clicks in one spot', signup_step: 'use a signup form', practice_step: 'step through a practice set',
    saved_toggle: 'save a posting or mark it applied', calendar_add: 'add a closing date to your calendar', guide_click: 'open a guide',
    return_visit_estimate: 'visited the site on an earlier day', pass_viewed: 'view the pass page', purchase_started: 'start, finish or fail a purchase',
    purchase_completed: 'start, finish or fail a purchase', purchase_failed: 'start, finish or fail a purchase', purchase_restored: 'sign in to a pass you already have',
  };
  assert.deepEqual(events.filter((e) => !SAID[e]), [], 'events with no line in SAID');
  const text = plain(read('privacy.html'));
  assert.deepEqual(events.filter((e) => !text.includes(SAID[e])), [], 'events /privacy does not describe');
  assert.doesNotMatch(text, /never (send|sent)[^.]*Umami|stay on your device/i, 'a claim the events contradict');
});

row('R4 no page with a token in its address sends the query string to Umami or in the next referrer; others keep it (UTM)', () => {
  assert.equal(umami.code, 0, umami.stderr);
  // the pages our emails link to with ?t=<token>, read from the server code that writes the links
  const server = readFileSync(root + 'server/handlers/signup.js', 'utf8');
  const tokenPages = [...new Set([...server.matchAll(/siteUrl\}(\/[\w/-]+)\?t=/g)].map((m) => m[1]).filter((p) => !p.startsWith('/api/')))];
  assert.deepEqual(tokenPages.sort(), ['/email/confirmed', '/email/unsubscribe']);
  const tag = (f) => read(f, umami).match(/<script\b[^>]*data-website-id=[^>]*>/)?.[0] ?? '';
  for (const path of tokenPages) {
    assert.match(tag(`${path.slice(1)}.html`), /\sdata-exclude-search="true"/, `${path}: Umami gets no query string`);
    assert.match(read(`${path.slice(1)}.html`, umami), /<meta name="referrer" content="no-referrer">/, `${path}: no referrer to the next page`);
  }
  for (const f of ['index.html', 'email.html', 'p/sunnybrook.html', 'pass.html']) {
    assert.ok(tag(f), `${f}: the Umami tag`);
    assert.doesNotMatch(tag(f), /exclude-search/, `${f}: keeps its query string`);
  }
  // 404.html has no static tag; analytics.js adds one there, without the query string
  assert.equal(tag('404.html'), '');
  assert.match(readFileSync(root + 'assets/analytics.js', 'utf8'), /s\.dataset\.excludeSearch = 'true'/);
});

row('R14 Save and Applied buttons are drawn hidden (JS shows them; with JS off they would do nothing)', () => {
  let marks = 0;
  for (const f of pages) {
    for (const tag of read(f).match(/<div\b[^>]*class="marks"[^>]*>/g) || []) {
      marks += 1;
      assert.match(tag, /\shidden[\s>]/, `${f}: ${tag}`);
    }
  }
  assert.ok(marks, 'the build has Save and Applied buttons');
});

row('R16 the form on a closed or unconfirmed posting promises the weekly roundup of all hospitals, not a hospital alert', () => {
  for (const id of quietIds) {
    const p = feed.postings.find((x) => x.id === id);
    const h = feed.hospitals.find((x) => x.id === p.hospital_id);
    const form = elements(mainOf(read(`p/${id}.html`)), /<div\b[^>]*data-zone="signup"[^>]*>/).find((el) => /data-signup="web-posting"/.test(el));
    const label = plain((form.match(/<label\b[^>]*>[\s\S]*?<\/label>/) || [''])[0]).trim();
    assert.ok(label.includes('weekly') && label.includes(`all ${feed.hospitals.length} hospitals`) && label.includes(h.short_name), `p/${id}: "${label}"`);
  }
});
