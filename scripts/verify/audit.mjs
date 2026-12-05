// The UI/UX audit's browser checks (docs/product/audit-2026-12-04.md, column Check = B), one row per ID.
//
//   npm run audit                 rows in TODO report todo-pass or todo-fail and never fail the run
//   AUDIT_STRICT=1 npm run audit  every row is a real check
//
// It builds a launch site (main with the flags on) into a temporary folder, serves it with scripts/dev-server.mjs,
// and drives Chrome through playwright-core (see _tools.mjs). Analytics events are read from the console: the
// built config.js has DEBUG off, so each browser context is served a config with DEBUG on and no Umami id, and
// track() logs "[analytics] <name> <props>". Pages outside the dev server get a blank stub, so no request leaves
// 127.0.0.1. The browser's clock starts on the build's day, so the pages draw the same states the build did.
// Prints one line per row: ID | status | detail. Exits 1 if a row outside TODO fails.
import { readFileSync, rmSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { launchChrome } from './_tools.mjs';
import { buildSite } from '../../tests/helpers/builds.mjs';
import { startDevServer } from '../dev-server.mjs';
import { viewRows, fill } from '../../assets/render.js';
import { ZONES } from '../../assets/analytics.js';
import { QUESTIONS_INDEX_PATH } from '../questions.mjs';

// Owner of each row that has not shipped. Shipping a row means deleting its line.
const TODO = {};
const STRICT = process.env.AUDIT_STRICT === '1';

const root = new URL('../../', import.meta.url).pathname;
const C = JSON.parse(readFileSync(root + 'shared/contract.json', 'utf8'));
const baseline = JSON.parse(readFileSync(root + 'docs/product/audit-baseline.json', 'utf8'));
const WIDTHS = [393, 980, 1280];
const HEIGHT = { 393: 852, 980: 800, 1280: 800, 1920: 1080 };
const HOSPITAL = 'sunnybrook-health-sciences-centre';
const GENERAL = '/questions/general-behavioural-star';
const EMAIL = 'audit.probe@school.ca';
// The control that shows a free answer (F39, F51, F58): a visible button or summary with this text.
const REVEAL = /(show|reveal|see).*answer/i;
const DEBUG_CONFIG = "export const CONFIG = { UMAMI_SRC: '', UMAMI_WEBSITE_ID: '', UMAMI_DOMAINS: '', FEEDBACK_EMAIL: '', DEBUG: true };";

const rows = new Map();
/** One row can take several checks: it passes when all of them do, and reports the first failures. */
const check = (id, ok, detail = '') => {
  const row = rows.get(id) || { ok: true, fails: [], note: detail };
  row.ok &&= Boolean(ok);
  if (!ok) row.fails.push(detail);
  rows.set(id, row);
};
/** Runs one scripted session; an exception fails every row it feeds. */
async function session(ids, fn) {
  try { await fn(); } catch (err) { for (const id of ids) check(id, false, `error: ${String(err.message || err).split('\n')[0].slice(0, 140)}`); }
}

const build = buildSite({ mode: 'launch' });
let server = null;
let browser = null;
const cleanup = async () => {
  await browser?.close().catch(() => {});
  await server?.close().catch(() => {});
  rmSync(build.out, { recursive: true, force: true });
};
process.once('SIGINT', () => { cleanup().finally(() => process.exit(130)); });

try {
  if (build.code !== 0) throw new Error(`build failed: ${build.stderr}`);
  const feed = JSON.parse(readFileSync(`${build.out}/feed/v1/postings.json`, 'utf8'));
  const questions = JSON.parse(readFileSync(`${build.out}/${QUESTIONS_INDEX_PATH}`, 'utf8'));
  const general = questions.sets.filter((s) => s.scope === 'general');
  const v = viewRows(feed, feed.as_of);
  const live = [...v.open, ...v.pools];
  const PAGES = ['/', '/pass', '/questions', `/questions/${HOSPITAL}`, GENERAL, '/p/sunnybrook', '/email', '/hospitals', '/app', '/guides', '/sign-in',
    `/p/${v.closed[0].p.id}`, '/what-is-a-clinical-extern-ontario'];

  server = await startDevServer({ dist: build.out, seconds: 900 });
  browser = await launchChrome();
  const origin = new URL(server.url).origin;
  const events = [];

  /** A fresh browser context with the analytics console tap, the build's day and no requests off 127.0.0.1. */
  async function open(width, { reducedMotion = 'no-preference', tap = true, at = origin, day = feed.as_of } = {}) {
    const context = await browser.newContext({ viewport: { width, height: HEIGHT[width] }, reducedMotion });
    await context.clock.install({ time: new Date(`${day}T15:00:00Z`) });
    await context.route((url) => url.origin !== at, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>outside</title>' }));
    if (tap) {
      await context.route(/\/assets\/config\.js(\?|$)/, (r) => r.fulfill({ contentType: 'text/javascript', body: DEBUG_CONFIG }));
      await context.addInitScript(() => {
        const info = console.info.bind(console);
        console.info = (...a) => info(...(a[0] === '[analytics]' && typeof a[1] === 'string' ? [a[0], a[1], JSON.stringify(a[2] ?? {})] : a));
      });
      context.on('console', (m) => {
        const x = m.text().match(/^\[analytics\] (\w+) (\{.*\})$/);
        if (x) events.push({ name: x[1], props: JSON.parse(x[2]), page: m.page() ? new URL(m.page().url()).pathname : '' });
      });
    }
    const page = await context.newPage();
    page.setDefaultTimeout(3000);
    page.setDefaultNavigationTimeout(20000);
    const go = (path) => page.goto(at + path, { waitUntil: 'networkidle' });
    return { context, page, go };
  }
  const since = () => { const n = events.length; return () => events.slice(n); };
  /** Wanted events, each { name, props } with props a subset, that are missing from `got`. */
  const missing = (got, wanted) => wanted.filter((w) => !got.some((e) => e.name === w.name && Object.entries(w.props).every(([k, val]) => (val instanceof RegExp ? val.test(e.props[k] ?? '') : e.props[k] === val))));
  const show = (list) => list.map((w) => `${w.name} ${JSON.stringify(w.props, (k, val) => (val instanceof RegExp ? String(val) : val))}`).join(', ');

  // ---------------------------------------------------------------- one pass over every page at every width
  function sweep({ tipsLead }) {
    const vis = (el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && el.getBoundingClientRect().width > 0;
    const all = (sel) => [...document.querySelectorAll(sel)].filter(vis);
    const inline = (el) => getComputedStyle(el).display.startsWith('inline');
    const blockOf = (el) => { let b = el; while (b.parentElement && inline(b)) b = b.parentElement; return b; };
    // A sentence link: an inline link whose own block has visible text outside any link or button (the WCAG inline exception).
    const sentence = (a) => {
      if (!inline(a)) return false;
      const block = blockOf(a.parentElement);
      const walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      for (let n; (n = walk.nextNode());) {
        const el = n.parentElement;
        if (n.textContent.trim() && !el.closest('a, button') && blockOf(el) === block && el.checkVisibility()) return true;
      }
      return false;
    };
    const label = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''} "${(el.innerText || el.value || '').trim().slice(0, 30)}"`;
    const links = all('a');
    const underlined = (a) => getComputedStyle(a).textDecorationLine.includes('underline');
    const interactive = all('a, button, input:not([type="hidden"]), select, textarea, summary').filter((el) => !(el.tagName === 'A' && sentence(el)));
    const leaves = [...document.querySelectorAll('main *')].filter((el) => !el.children.length && vis(el)).map((el) => el.getBoundingClientRect());
    const tips = !tipsLead ? [] : [...document.querySelectorAll('body *')].filter((el) => el.textContent.trim() === tipsLead && ![...el.children].some((k) => k.textContent.trim() === tipsLead));
    const shown = (el) => { for (let x = el; x && x !== document.body; x = x.parentElement) { if (x.matches('details, [data-reveal]')) return true; if (getComputedStyle(x).display === 'none') return false; } return true; };
    const marker = (s) => getComputedStyle(s).display === 'list-item' || ['::before', '::after'].some((p) => !['none', 'normal'].includes(getComputedStyle(s, p).content)) || !!s.querySelector('svg');
    return {
      innerHeight,
      overflowX: document.documentElement.scrollWidth - innerWidth,
      yellows: all('.btn.primary').map((b) => b.getBoundingClientRect().top + scrollY).sort((a, b) => a - b),
      btnOverflow: all('.btn').filter((b) => b.scrollWidth > b.clientWidth + 1).map(label),
      // A .fit button is stretched when it is wider than its label needs (max-content, capped by its max-width).
      // Comparing it with its parent failed a button whose parent hugs it, such as an auto grid column.
      fitWide: all('.btn.fit').filter((b) => { const w = b.getBoundingClientRect().width; b.style.width = 'max-content'; const need = b.getBoundingClientRect().width; b.style.width = ''; return w > need + 1; }).map(label),
      underlinedLoose: links.filter((a) => underlined(a) && !sentence(a)).length,
      sentenceBare: links.filter((a) => sentence(a) && !underlined(a)).map(label),
      smallTargets: interactive.filter((el) => el.getBoundingClientRect().height < 43.5).map((el) => `${label(el)} ${Math.round(el.getBoundingClientRect().height)}px`),
      contentWidth: leaves.length ? Math.max(...leaves.map((r) => r.right)) - Math.min(...leaves.map((r) => r.left)) : 0,
      summaryBare: all('summary').filter((s) => !marker(s)).map(label),
      summaryNotFlex: all('summary').filter((s) => getComputedStyle(s).display !== 'flex').map(label),
      generalShown: new Set(links.map((a) => a.getAttribute('href')).filter((h) => /^\/questions\/general-/.test(h))).size,
      tipsHeads: tips.length,
      tipsHidden: tips.filter((t) => !shown(t)).length,
      emailWidths: all('input[type="email"]').map((i) => Math.round(i.getBoundingClientRect().width)),
      toc: [...document.querySelectorAll('.guide-toc li')].map((li) => getComputedStyle(li).display),
    };
  }

  const at = {};
  for (const width of WIDTHS) {
    const { context, page, go } = await open(width, { tap: false });
    for (const path of PAGES) { await go(path); at[`${width} ${path}`] = await page.evaluate(sweep, { tipsLead: C.questions.tipsLead }); }
    await context.close();
  }
  const each = (fn) => Object.entries(at).flatMap(([key, m]) => fn(m, key) || []);

  for (const path of ['/questions', `/questions/${HOSPITAL}`]) {
    for (const w of WIDTHS) check('F1', at[`${w} ${path}`].generalShown === general.length, `${path} at ${w}: ${at[`${w} ${path}`].generalShown}/${general.length} general sets visible`);
  }
  const hq = at[`393 /questions/${HOSPITAL}`];
  check('F2', hq.tipsHeads > 0 && hq.tipsHidden === 0, `${hq.tipsHidden} of ${hq.tipsHeads} "${C.questions.tipsLead}" headings hidden at 393`);
  const crowded = each((m, key) => (m.yellows.some((top, i) => i && top - m.yellows[i - 1] < m.innerHeight) ? key : null));
  check('F5', !crowded.length, crowded.length ? `two yellow buttons within one screen: ${crowded.join(', ')}` : `${Object.keys(at).length} page loads`);
  const overflow = each((m, key) => m.btnOverflow.map((b) => `${key} ${b}`));
  const fit = each((m, key) => m.fitWide.map((b) => `${key} ${b}`));
  check('F6', !overflow.length && !fit.length, [...overflow, ...fit.map((b) => `full-width .fit: ${b}`)].slice(0, 3).join('; '));
  const wide = each((m, key) => (m.overflowX > 0 ? `${key} +${m.overflowX}px` : null));
  check('F7', !wide.length, wide.slice(0, 4).join(', '));
  const narrow = at['393 /email'].emailWidths.filter((n) => n < 200);
  check('F8', at['393 /email'].emailWidths.length && !narrow.length, `email inputs at 393: ${at['393 /email'].emailWidths.join(', ')}px`);
  const toc = at['1280 /pass'].toc;
  check('F9', toc.length && toc.every((d) => d === 'list-item'), `.guide-toc li on /pass: ${[...new Set(toc)].join(', ') || 'none'}`);
  const loose = { '/': 5, '/questions': 10 };
  for (const [path, max] of Object.entries(loose)) check('F19', at[`1280 ${path}`].underlinedLoose <= max, `${path} at 1280: ${at[`1280 ${path}`].underlinedLoose} underlined links outside sentences (max ${max})`);
  const bare = each((m, key) => m.sentenceBare.map((b) => `${key} ${b}`));
  check('F19', !bare.length, `sentence links without an underline: ${bare.slice(0, 3).join('; ')}`);
  const small = PAGES.flatMap((p) => at[`393 ${p}`].smallTargets.map((t) => `${p} ${t}`));
  check('F23', !small.length, `${small.length} targets under 44px at 393: ${small.slice(0, 3).join('; ')}`);
  const noMarker = each((m, key) => m.summaryBare.map((s) => `${key} ${s}`));
  check('F25', !noMarker.length, noMarker.slice(0, 3).join('; '));
  // The shared chevron (summary::after, margin-left auto) sits at the right only in a flex row.
  const notFlex = each((m, key) => m.summaryNotFlex.map((s) => `${key} ${s}`));
  check('R18', !notFlex.length, notFlex.length ? `not a flex row: ${notFlex.slice(0, 3).join('; ')}` : `every visible summary on ${Object.keys(at).length} page loads is a flex row`);
  await session(['F42'], async () => {
    const { context, page, go } = await open(1280, { tap: false });
    await go('/questions');
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    check('F42', h <= 1400, `/questions at 1280 is ${h}px tall`);
    await context.close();
  });

  // ---------------------------------------------------------------- wide screen, reduced motion, budget
  await session(['F24'], async () => {
    const { context, page, go } = await open(1920, { tap: false });
    for (const path of PAGES) { await go(path); const m = await page.evaluate(sweep, { tipsLead: '' }); check('F24', m.contentWidth <= 1281, `${path} at 1920: content ${Math.round(m.contentWidth)}px wide`); }
    await context.close();
  });
  await session(['F21'], async () => {
    const motion = () => ({ animations: document.getAnimations().length, transitions: [...document.querySelectorAll('*')].filter((el) => getComputedStyle(el).transitionDuration.split(',').some((d) => parseFloat(d) > 0)).length });
    const calm = await open(1280, { tap: false });
    await calm.go('/');
    const moving = await calm.page.evaluate(motion);
    await calm.context.close();
    check('F21', moving.animations + moving.transitions > 0, 'with no preference the home page has no motion to reduce');
    const { context, page, go } = await open(1280, { reducedMotion: 'reduce', tap: false });
    for (const path of PAGES) { await go(path); const m = await page.evaluate(motion); check('F21', !m.animations && !m.transitions, `${path} with reduced motion: ${m.animations} animations, ${m.transitions} elements with a transition`); }
    await context.close();
  });
  await session(['F20', 'F22', 'F26', 'F27', 'F31'], async () => {
    const { context, page, go } = await open(1280, { tap: false });
    await go('/');
    const hero = await page.evaluate((openIds) => {
      const vis = (el) => el.checkVisibility() && el.getBoundingClientRect().width > 0;
      const rows = [...document.querySelectorAll('a[href^="/p/"]')].filter((a) => vis(a) && !a.closest('#peek') && openIds.includes(a.getAttribute('href').slice(3)));
      const tops = rows.map((a) => a.getBoundingClientRect().top + scrollY);
      const forms = [...document.querySelectorAll('form[data-signup]')].filter(vis).map((f) => f.getBoundingClientRect().top + scrollY);
      return {
        mascot: [...document.querySelectorAll('svg')].some((s) => vis(s) && s.getBoundingClientRect().width >= 60 && s.getBoundingClientRect().top < innerHeight),
        animations: document.getAnimations().length,
        peekRows: [...document.querySelectorAll('#peek a[href^="/p/"]')].filter(vis).length,
        firstRow: tops.length ? Math.min(...tops) : null,
        formAfterList: tops.length ? forms.some((top) => top > Math.max(...tops)) : false,
      };
    }, live.map((r) => r.p.id));
    check('F22', hero.mascot && hero.animations > 0, `inline mascot: ${hero.mascot}; animations running: ${hero.animations}`);
    check('F26', hero.peekRows >= 1, `#peek posting rows at 1280: ${hero.peekRows}`);
    check('F27', hero.firstRow !== null && hero.firstRow < 800, `first open posting row top at 1280x800: ${hero.firstRow === null ? 'none' : Math.round(hero.firstRow) + 'px'}`);
    check('F31', hero.formAfterList, 'a signup form visible after the list at 1280');
    const yellow = page.locator('.btn.primary:visible').first();
    const style = () => yellow.evaluate((b) => { const s = getComputedStyle(b); return { transform: s.transform, shadow: s.boxShadow, duration: s.transitionDuration }; });
    const before = await style();
    await yellow.hover();
    await page.waitForTimeout(450);
    const after = await style();
    check('F20', before.duration.split(',').some((d) => parseFloat(d) > 0) && (before.transform !== after.transform || before.shadow !== after.shadow), `transition ${before.duration}; hover changes transform or shadow: ${before.transform !== after.transform || before.shadow !== after.shadow}`);
    await context.close();
  });
  await session(['F36'], async () => {
    const { context, page, go } = await open(393, { tap: false });
    await go('/pass');
    const top = await page.evaluate(() => document.getElementById('buy').closest('form').getBoundingClientRect().top + scrollY);
    check('F36', top < 1.5 * HEIGHT[393], `buy form top at 393: ${Math.round(top)}px (limit ${1.5 * HEIGHT[393]})`);
    await context.close();
  });
  await session(['F41'], async () => {
    const { context, page, go } = await open(393, { tap: false });
    await go(`/questions/${HOSPITAL}`);
    const q = questions.sets.find((s) => s.hospitalId === HOSPITAL).free.find((x) => x.tips?.length);
    const size = (text) => page.evaluate((t) => {
      const el = [...document.querySelectorAll('body *')].find((e) => e.textContent.trim() === t && ![...e.children].some((k) => k.textContent.trim() === t));
      return el ? parseFloat(getComputedStyle(el).fontSize) : null;
    }, text);
    const [prompt, tip] = [await size(q.prompt), await size(q.tips[0])];
    check('F41', prompt && tip && prompt > tip, `question ${prompt}px, tips ${tip}px at 393`);
    await context.close();
  });
  await session(['BUDGET'], async () => {
    const { context, page, go } = await open(1280, { tap: false });
    const bodies = [];
    page.on('response', (r) => { if (/\.(css|js)$/.test(new URL(r.url()).pathname)) bodies.push(r.body().then((b) => gzipSync(b).length)); });
    await go('/');
    const total = (await Promise.all(bodies)).reduce((a, b) => a + b, 0);
    check('BUDGET', total <= baseline.budget, `home CSS and JS ${total} B gzip; baseline ${baseline.total}, budget ${baseline.budget}`);
    await context.close();
  });

  // ---------------------------------------------------------------- scripted sessions with the analytics tap
  const typeOf = (r) => (r.group === 'pools' ? 'pool' : r.group === 'unconfirmed' ? 'unconfirmed' : 'posting');
  await session(['F4'], async () => {
    const { context, page, go } = await open(1280);
    const clicks = [v.open[0], v.pools[0], v.unconfirmed.find((r) => /^https:/.test(r.p.source_url || ''))].filter(Boolean)
      .map((r) => ['/', `tr[data-posting="${r.p.id}"] a[href^="https:"]`, r]).concat([[`/p/${v.open[0].p.id}`, 'a[data-apply]', v.open[0]]]);
    for (const [path, link, r] of clicks) {
      await go(path);
      const got = since();
      // F28 folds the rows that are not open into one closed "Not open right now" list at every width: open it as a reader would.
      if (r.group === 'unconfirmed') await page.locator('details.notopen > summary').click();
      await page.locator(link).first().click();
      await page.waitForTimeout(200);
      const want = { name: 'posting_click', props: { hospital: r.h.id, posting: r.p.id, type: typeOf(r) } };
      check('F4', !missing(got(), [want]).length, `${path} ${typeOf(r)} link: want ${show([want])}, got ${show(got().filter((e) => e.name === 'posting_click')) || 'nothing'}`);
    }
    await context.close();
  });
  await session(['F29'], async () => {
    const { context, page, go } = await open(1280);
    const r = v.open[0];
    await go(`/p/${r.p.id}`);
    const [popup] = await Promise.all([context.waitForEvent('page', { timeout: 3000 }).catch(() => null), page.locator('a[data-apply]').first().click()]);
    const panel = popup ? await page.evaluate((h) => {
      const p = [...document.querySelectorAll('[data-zone="apply_panel"]')].find((el) => el.checkVisibility());
      return !!p && !!p.querySelector('form[data-signup]') && !!p.querySelector(`a[href^="/questions/${h}"], a[href^="/practice"]`);
    }, r.h.id) : false;
    check('F29', popup && panel, `new tab: ${!!popup}; visible apply_panel with signup and ${r.h.short_name} practice: ${panel}`);
    await context.close();
  });
  await session(['F14'], async () => {
    const { context, page, go } = await open(1280);
    await go('/robots.txt');
    const yesterday = new Date(Date.parse(feed.as_of) - 864e5).toISOString().slice(0, 10);
    await page.evaluate((d) => localStorage.setItem('et_last_visit_day', d), yesterday);
    const got = since();
    await go('/questions');
    check('F14', got().some((e) => e.name === 'return_visit_estimate'), 'return_visit_estimate on /questions after a visit yesterday');
    await context.close();
  });
  await session(['F49'], async () => {
    const { context, page, go } = await open(1280);
    const got = since();
    await go('/');
    await page.waitForTimeout(1500);
    await page.locator('.chip[data-filter="pools"]').click();
    for (let y = 0; y <= 10; y += 1) { await page.mouse.wheel(0, 600); await page.waitForTimeout(250); }
    await page.waitForTimeout(1200);
    // Playwright drops console output from a page that is unloading, so fire the leave event while it can be read.
    await page.evaluate(() => dispatchEvent(new Event('pagehide')));
    await go('/robots.txt');
    const zone = new RegExp(`^(${ZONES.join('|')})$`);
    const lost = missing(got(), [
      { name: 'zone_view', props: { page: '/', zone: 'hero' } },
      { name: 'ui_click', props: { page: '/', zone: 'openings' } },
      { name: 'scroll_depth', props: { page: '/', pct: '100' } },
      { name: 'zone_dwell', props: { page: '/', zone, secs: /^(1-3|3-10|10-30|30\+)$/ } },
    ]);
    const unknown = got().filter((e) => 'zone' in e.props && !zone.test(e.props.zone));
    check('F49', !lost.length && !unknown.length, lost.length ? `missing ${show(lost)}` : unknown.length ? `unknown zones: ${unknown.map((e) => e.props.zone).join(', ')}` : 'zone_view, ui_click, scroll_depth, zone_dwell');
    await context.close();
  });
  await session(['F50', 'F55'], async () => {
    const { context, page, go } = await open(1280);
    const got = since();
    await go('/email');
    const input = page.locator('form[data-signup="web-email"] input[type="email"]');
    await input.click();
    await input.fill('not-an-email');
    await page.locator('form[data-signup="web-email"] button[type="submit"]').click();
    await page.waitForTimeout(300);
    await input.fill(EMAIL);
    await page.locator('form[data-signup="web-email"] button[type="submit"]').click();
    await page.waitForURL('**/email/sent', { timeout: 5000 }).catch(() => {});
    const lost = missing(got(), ['focus', 'error', 'submit'].map((step) => ({ name: 'signup_step', props: { surface: 'web-email', step } })));
    check('F50', !lost.length, lost.length ? `missing ${show(lost)}` : 'focus, error and submit with surface web-email');
    await context.close();
  });
  await session(['F51'], async () => {
    const { context, page, go } = await open(1280);
    const id = GENERAL.split('/').pop();
    const got = since();
    await go(`/practice?set=${id}`);
    const start = page.getByRole('button', { name: C.web.practiceStart });
    const canStart = await start.isVisible();
    if (canStart) {
      await start.click();
      for (let i = 0; i < 12; i += 1) {
        const reveal = page.locator('button:visible, summary:visible').filter({ hasText: REVEAL }).first();
        if (await reveal.count()) await reveal.click();
        const next = page.getByRole('button', { name: C.web.practiceNext });
        if (!(await next.isVisible())) break;
        await next.click();
      }
      await page.waitForTimeout(300);
    }
    const lost = missing(got(), ['start', 'reveal', 'next', 'done'].map((step) => ({ name: 'practice_step', props: { set: id, step } })));
    check('F51', !lost.length, lost.length ? `${canStart ? '' : `no "${C.web.practiceStart}" button for a free reader; `}missing ${show(lost)}` : 'start, reveal, next and done');
    await context.close();
  });
  await session(['F39', 'F58'], async () => {
    const { context, page, go } = await open(393);
    const set = general.find((s) => `/questions/${s.id}` === GENERAL);
    const tipsShown = () => page.evaluate((lead) => [...document.querySelectorAll('body *')].some((el) => el.textContent.trim() === lead && el.checkVisibility()), C.questions.tipsLead);
    await go(GENERAL);
    const step = await page.evaluate((t) => document.body.innerText.includes(t), fill(C.web.practiceOf, { n: 1, total: set.free.length }));
    const before = await tipsShown();
    const control = page.locator('button:visible, summary:visible').filter({ hasText: REVEAL }).first();
    const hasControl = (await control.count()) > 0;
    if (hasControl) await control.click();
    const afterReveal = hasControl && (await tipsShown());
    check('F39', step && !before && afterReveal, `"${fill(C.web.practiceOf, { n: 1, total: set.free.length })}" shown: ${step}; answer hidden first: ${!before}; reveal control: ${hasControl}; shown after reveal: ${afterReveal}`);
    await page.reload({ waitUntil: 'networkidle' });
    const kept = afterReveal && !before && (await tipsShown());
    await go('/questions');
    const done = await page.evaluate((t) => document.body.innerText.includes(t), `1 of ${set.free.length} done`);
    check('F58', kept && done, `a revealed answer is still shown after reload: ${kept}; index shows "1 of ${set.free.length} done": ${done}`);
    await context.close();
  });
  // The live data has no first_seen dates, so "new since your last visit" runs on the v3.1 fixture build.
  await session(['F56'], async () => {
    const day = '2026-12-02';
    const fx = buildSite({ mode: 'launch', today: day, data: root + 'tests/fixtures/v31-hospitals.json' });
    const fxServer = fx.code === 0 ? await startDevServer({ dist: fx.out, seconds: 300 }) : null;
    try {
      if (!fxServer) throw new Error(`fixture build failed: ${fx.stderr}`);
      const fxFeed = JSON.parse(readFileSync(`${fx.out}/feed/v1/postings.json`, 'utf8'));
      const fxv = viewRows(fxFeed, day);
      const fxLive = [...fxv.open, ...fxv.pools];
      const days = [...new Set(fxLive.map((r) => r.p.first_seen).filter(Boolean))].sort();
      const last = new Date(Date.parse(days.at(-1)) - 864e5).toISOString().slice(0, 10);
      const fresh = fxLive.filter((r) => r.p.first_seen > last);
      const { context, page, go } = await open(1280, { at: new URL(fxServer.url).origin, day });
      await go('/robots.txt');
      await page.evaluate((d) => localStorage.setItem('et_last_visit_day', d), last);
      await go('/');
      const seen = await page.evaluate((ids) => ({
        marked: ids.filter((id) => [...document.querySelectorAll(`[data-posting="${id}"] [data-since], [data-posting="${id}"][data-since]`)].some((el) => el.checkVisibility())).length,
        text: document.body.innerText,
      }), fresh.map((r) => r.p.id));
      const counted = new RegExp(`\\b${fresh.length}\\b[^.\\n]{0,40}since your last visit|since your last visit[^.\\n]{0,40}\\b${fresh.length}\\b`, 'i').test(seen.text);
      check('F56', fresh.length && seen.marked === fresh.length && counted, `fixture: ${seen.marked}/${fresh.length} postings newer than ${last} marked [data-since]; count shown: ${counted}`);
      await context.close();
    } finally {
      await fxServer?.close();
      rmSync(fx.out, { recursive: true, force: true });
    }
  });
  await session(['F57'], async () => {
    const { context, page, go } = await open(1280);
    const id = v.open[0].p.id;
    await go(`/p/${id}`);
    for (const control of ['[data-save]', '[data-applied]']) if (await page.locator(`${control}:visible`).count()) await page.locator(`${control}:visible`).first().click();
    await page.reload({ waitUntil: 'networkidle' });
    const state = await page.evaluate((pid) => ({
      save: document.querySelector('[data-save]')?.getAttribute('aria-pressed'),
      applied: document.querySelector('[data-applied]')?.getAttribute('aria-pressed'),
      stored: JSON.parse(localStorage.getItem('et_saved_v1') || '{}')[pid] || null,
    }), id);
    check('F57', state.save === 'true' && state.applied === 'true' && state.stored?.saved === true && /^\d{4}-\d{2}-\d{2}$/.test(state.stored?.applied || ''), `after reload: ${JSON.stringify(state)}`);
    await context.close();
  });
  // ---------------------------------------------------------------- review fixes (R rows in the ledger)
  const nextDay = new Date(Date.parse(feed.as_of) + 864e5).toISOString().slice(0, 10);
  await session(['R6'], async () => {
    const { context, page, go } = await open(1280);
    const got = since();
    for (const path of ['/sign-in', '/email/sent', '/pass/active', '/nowhere', '/']) { await go(path); await page.waitForTimeout(600); }
    const depth = got().filter((e) => e.name === 'scroll_depth');
    check('R6', !depth.length, depth.length ? `scroll_depth with no scroll: ${show(depth)}` : 'no scroll_depth on 5 page loads without a scroll (F49 has one after a scroll)');
    await context.close();
  });
  await session(['R7'], async () => {
    // A day after the build: home.js redraws the lists and the peek card, so their zones are new elements.
    const { context, page, go } = await open(1280, { day: nextDay });
    const got = since();
    await go('/');
    await page.waitForFunction((d) => document.getElementById('results').dataset.asOf === d, nextDay);
    await page.locator('details.notopen').scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    const views = got().filter((e) => e.name === 'zone_view' && e.props.page === '/');
    const twice = [...new Set(views.map((e) => e.props.zone))].filter((z) => views.filter((e) => e.props.zone === z).length > 1);
    check('R7', views.some((e) => e.props.zone === 'notopen') && !twice.length, `zone_view after the redraw: ${views.map((e) => e.props.zone).join(', ')}${twice.length ? `; twice: ${twice.join(', ')}` : ''}`);
    await context.close();
  });
  await session(['R8'], async () => {
    const { context, page, go } = await open(1280);
    await go('/hospitals');
    const got = since();
    await page.waitForTimeout(1500);
    await page.evaluate(() => { // the tab goes to the background
      for (const [k, v] of [['visibilityState', 'hidden'], ['hidden', true]]) Object.defineProperty(document, k, { configurable: true, get: () => v });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.clock.fastForward(60000); // a minute in a background tab, then the tab is closed
    await page.evaluate(() => dispatchEvent(new Event('pagehide')));
    const dwell = got().filter((e) => e.name === 'zone_dwell');
    check('R8', dwell.length && !dwell.some((e) => e.props.secs === '30+'), `zone_dwell after 1.5 s visible and 60 s hidden: ${show(dwell) || 'none'}`);
    await context.close();
  });
  await session(['R10'], async () => {
    const { context, page, go } = await open(1280);
    const r = v.open[0];
    // The live data has no closing dates, so no page has a calendar link. Draw one as posting.js redraws a posting.
    const withCalendar = (id) => page.evaluate(async (pid) => {
      const [{ postingMain }, { CONTRACT }] = await Promise.all([import('/assets/render.js'), import('/assets/contract.js')]);
      const f = await (await fetch('/feed/v1/postings.json')).json();
      const p = f.postings.find((x) => x.id === pid);
      document.getElementById('posting-main').innerHTML = postingMain(p, f.hospitals.find((h) => h.id === p.hospital_id), f, f.as_of, CONTRACT, { cal: `/cal/${pid}.ics` });
    }, id);
    const clicks = [[`/p/${r.p.id}`, 'a[href^="/cal/"]', { name: 'calendar_add', props: { hospital: r.h.id, via: 'ics' } }],
      ['/pass', 'main a[href^="/guide"]', { name: 'guide_click', props: {} }], ['/guides', 'a[href="/what-is-a-clinical-extern-ontario"]', { name: 'guide_click', props: {} }]];
    for (const [path, link, want] of clicks) {
      await go(path);
      if (path.startsWith('/p/')) await withCalendar(r.p.id);
      await page.evaluate(() => addEventListener('click', (e) => e.preventDefault())); // stay on the page, so its console is read
      const got = since();
      await page.locator(link).first().click();
      check('R10', !missing(got(), [want]).length, `${path} ${link}: want ${show([want])}, got ${show(got().filter((e) => e.name !== 'ui_click')) || 'nothing'}`);
    }
    await context.close();
  });
  await session(['R11'], async () => {
    const { context, page, go } = await open(1280);
    await go('/hospitals');
    const got = since();
    await page.locator('p.lede').click({ clickCount: 3 });
    await page.waitForTimeout(300); // console messages arrive after the click resolves
    const selected = await page.evaluate(() => String(getSelection()).length);
    const triple = got().filter((e) => e.name === 'rage_click').length;
    await page.evaluate(() => getSelection().removeAllRanges());
    for (let i = 0; i < 3; i += 1) await page.mouse.click(20, 400); // nothing selected: three quick clicks on the empty margin
    await page.waitForTimeout(300);
    const rage = got().filter((e) => e.name === 'rage_click').length - triple;
    check('R11', selected && !triple && rage === 1, `triple-click selecting ${selected} characters: ${triple} rage_click; 3 clicks on empty space: ${rage}`);
    await context.close();
  });
  await session(['R12'], async () => {
    const { context, page, go } = await open(1280);
    await page.route('**/api/signup/confirm', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ email: EMAIL }) }));
    const got = since();
    await go('/email/confirmed?t=audit-token');
    await page.waitForTimeout(300);
    const want = { name: 'signup_step', props: { step: 'confirmed' } };
    check('R12', !missing(got(), [want]).length, `/email/confirmed with a good token: want ${show([want])}, got ${show(got().filter((e) => e.name === 'signup_step')) || 'nothing'}`);
    await context.close();
  });

  // A short list: the v3.1 fixture on a day when nothing is open, so the hero form and the form after the list share a screen.
  await session(['F5'], async () => {
    const day = '2026-12-31';
    const fx = buildSite({ mode: 'launch', today: day, data: root + 'tests/fixtures/v31-hospitals.json', allowStale: true });
    const fxServer = fx.code === 0 ? await startDevServer({ dist: fx.out, seconds: 300 }) : null;
    try {
      if (!fxServer) throw new Error(`fixture build failed: ${fx.stderr}`);
      for (const width of [980, 1280]) {
        const { context, page, go } = await open(width, { at: new URL(fxServer.url).origin, day, tap: false });
        await go('/');
        const m = await page.evaluate(sweep, { tipsLead: '' });
        const rows = await page.evaluate(() => document.querySelectorAll('#results tr[data-tags~="open"], #results tr[data-tags~="pools"]').length);
        check('F5', !m.yellows.some((top, i) => i && top - m.yellows[i - 1] < m.innerHeight), `empty list at ${width}: ${rows} open rows, yellow buttons at ${m.yellows.map(Math.round).join(', ') || 'none'}px`);
        await context.close();
      }
    } finally {
      await fxServer?.close();
      rmSync(fx.out, { recursive: true, force: true });
    }
  });
  await session(['R13'], async () => {
    const { context, page, go } = await open(1280);
    await go('/robots.txt');
    await page.evaluate((ids) => localStorage.setItem('et_saved_v1', JSON.stringify(Object.fromEntries(ids.map((id) => [id, { saved: true }])))), [v.open[0].p.id, v.closed[0].p.id]);
    await go('/');
    const state = () => page.evaluate(() => {
      const chip = (k) => document.querySelector(`#results .chip[data-filter="${k}"]`);
      const shown = new Set([...document.querySelectorAll('#results [data-posting]')].filter((el) => el.checkVisibility()).map((el) => el.dataset.posting));
      return { label: chip('saved').textContent, disabled: chip('saved').disabled, all: chip('all').classList.contains('on'), shown: shown.size };
    });
    await page.locator('.chip[data-filter="saved"]').click();
    const on = await state();
    await page.locator('#results [data-save][aria-pressed="true"]:visible').first().click();
    const off = await state();
    const n = Number(on.label.match(/\d+$/)[0]);
    check('R13', n === 1 && on.shown === n && /\b0$/.test(off.label) && off.disabled && off.all && off.shown > 1,
      `an open and a closed posting saved; Saved filter: chip "${on.label}", ${on.shown} shown. After unsaving: chip "${off.label}"${off.disabled ? ' (disabled)' : ''}, All on: ${off.all}, ${off.shown} shown`);
    await context.close();
  });
  await session(['R17'], async () => {
    const { context, page, go } = await open(393, { tap: false });
    for (const path of [GENERAL, `/questions/${HOSPITAL}`]) {
      await go(`${path}?from=app`);
      const said = await page.evaluate(() => [...document.querySelectorAll('body *')]
        .filter((el) => el.checkVisibility() && [...el.childNodes].some((n) => n.nodeType === 3 && /\bthe pass\b|CA\$/i.test(n.textContent))) // a sentence about the pass or a price; a bare PASS badge is a label
        .map((el) => el.textContent.trim().slice(0, 50)));
      check('R17', !said.length, `${path}?from=app at 393: ${said.length ? `pass mentions shown: ${said.slice(0, 3).join(' | ')}` : 'no pass mention shown'}`);
    }
    await context.close();
  });
  await session(['R19'], async () => {
    const { context, page, go } = await open(1280, { tap: false });
    const flow = () => page.evaluate(() => ({ cards: [...document.querySelectorAll('#set-questions [data-q]')].map((c) => !c.hidden), cats: [...document.querySelectorAll('#set-questions [data-q]')].map((c) => c.dataset.cat), stepping: !document.querySelector('#set-flow [data-qnav]').hidden }));
    const start = page.getByRole('button', { name: C.web.practiceStart });
    await go(`/practice?set=${GENERAL.split('/').pop()}`);
    await start.click();
    for (let i = 0; i < 12 && (await page.locator('#set-flow [data-qnav]').isVisible()); i += 1) await page.locator('#set-flow [data-skip]:visible, #set-flow [data-next]:visible').first().click();
    await start.click(); // practice again after a finish
    const again = await flow();
    check('R19', again.stepping && again.cards.indexOf(true) === 0 && again.cards.filter(Boolean).length === 1, `practice again after a finish: card ${again.cards.indexOf(true) + 1} of ${again.cards.length}, ${again.cards.filter(Boolean).length} shown`);
    // A pass holder's category chip in the middle of the flow. The reply is the full-access shape, with the free questions.
    const set = questions.sets.find((s) => s.hospitalId === HOSPITAL);
    await page.route((url) => url.pathname === '/api/questions', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ access: 'full', sets: [{ ...set, questions: set.free }] }) }));
    await go(`/practice?set=${set.id}`);
    await start.click();
    await page.locator('#set-chips .chip').last().click();
    const picked = await flow();
    const cat = await page.locator('#set-chips .chip').last().getAttribute('data-cat');
    const want = picked.cats.filter((c) => c === cat).length;
    check('R19', !picked.stepping && picked.cards.filter(Boolean).length === want && picked.cards.every((shown, i) => shown === (picked.cats[i] === cat)),
      `a category chip in the middle of the flow: flow ${picked.stepping ? 'still running' : 'left'}, ${picked.cards.filter(Boolean).length} cards shown, ${want} in "${cat}"`);
    await context.close();
  });

  // F55 runs over every event every session logged, so it goes last.
  const typed = events.filter((e) => Object.values(e.props).some((val) => /audit\.probe|not-an-email|@/.test(String(val))));
  check('F55', events.some((e) => e.name === 'signup_step') && !typed.length, typed.length ? `typed text in ${show(typed)}` : `${events.length} events, ${events.filter((e) => e.name === 'signup_step').length} from signup forms, none with typed text`);
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await cleanup();
}

const order = (id) => (id === 'BUDGET' ? 999 : (id[0] === 'R' ? 100 : 0) + Number(id.slice(1)));
let failed = 0;
console.log('\nID | status | detail');
for (const [id, r] of [...rows].sort(([a], [b]) => order(a) - order(b))) {
  const todo = TODO[id] && !STRICT;
  const status = todo ? (r.ok ? 'todo-pass' : 'todo-fail') : r.ok ? 'pass' : 'fail';
  if (status === 'fail') failed += 1;
  console.log(`${id} | ${status}${todo ? ` (${TODO[id]})` : ''} | ${r.ok ? r.note : r.fails.slice(0, 2).join('; ') + (r.fails.length > 2 ? ` (+${r.fails.length - 2} more)` : '')}`);
}
console.log(`\n${rows.size} rows: ${failed} failing${STRICT ? ' (strict)' : ''}, ${[...rows.keys()].filter((id) => TODO[id] && !STRICT).length} todo`);
if (failed) process.exitCode = 1;
