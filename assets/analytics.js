// Analytics wrapper (Umami). OFF until a website id is set in config.js, so nothing is sent locally.
// Privacy rules:
// - never send the student's program, year, BCLS answer or any combination of them;
// - no identifiers; Umami is cookieless;
// - "return visit" is an estimate from a localStorage date flag, never an ID.
import { CONFIG } from './config.js';

const enabled = Boolean(CONFIG.UMAMI_WEBSITE_ID && CONFIG.UMAMI_SRC);

/** Runs on every page (site.js or article.js): the visit date, the zone and click events, then Umami itself. */
export function initAnalytics() {
  // Ontario's date, as ontarioToday() in logic.js gives it (not imported: logic.js is too big for every page).
  markVisit(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()));
  if (enabled || CONFIG.DEBUG) watchPage();
  if (!enabled) {
    if (CONFIG.DEBUG) console.info('[analytics] disabled: no website id set. Events are logged to the console only.');
    return;
  }
  // The production build puts a static Umami <script> tag in each page's <head>. Don't add a second one.
  if (document.querySelector('script[data-website-id]')) return;
  const s = document.createElement('script');
  s.defer = true;
  s.src = CONFIG.UMAMI_SRC;
  s.dataset.websiteId = CONFIG.UMAMI_WEBSITE_ID;
  s.dataset.doNotTrack = 'true';             // respect browser Do Not Track
  // In a production build only 404.html gets here, and its address can be any mistyped link, a token included.
  s.dataset.excludeSearch = 'true';
  if (CONFIG.UMAMI_DOMAINS) s.dataset.domains = CONFIG.UMAMI_DOMAINS; // only count on the real domain
  document.head.appendChild(s);
}

// Browser storage. Every key lives on this device only and is never sent. /privacy must list each one.
//   et_last_visit_day  'YYYY-MM-DD'                                          markVisit, below
//   et_prev_visit_day  'YYYY-MM-DD' or '' (sessionStorage)                   the visit day before this tab's, markVisit
//   et_saved_v1        { [postingId]: { saved?: true, applied?: 'YYYY-MM-DD' } } saved and applied postings
//   et_practice_v1     { [setId]: string[] }                                  ids of the questions revealed in each set

/** Named page areas for zone events. Every interactive element sits inside one [data-zone]. */
export const ZONES = Object.freeze(['nav', 'hero', 'peek', 'openings', 'notopen', 'apply_panel', 'practice', 'pass', 'signup', 'app', 'footer', 'crumb',
  'posting', 'related', 'hospitals', 'question', 'locked', 'about', 'sets', 'guide', 'buy', 'email', 'signin', 'article']);

// The allow-list keeps sensitive properties out even if a caller passes them.
const ALLOWED = {
  filter_used: ['field'],                // which control was touched, never its value
  posting_click: ['hospital', 'posting', 'type'], // hospital id, posting id, type = posting | pool | unconfirmed
  // Zones: `zone` is one of ZONES, `el` a short fixed name for the element, never its text.
  ui_click: ['page', 'zone', 'el', 'hospital'],
  zone_view: ['page', 'zone'],
  zone_dwell: ['page', 'zone', 'secs'],   // secs = '1-3' | '3-10' | '10-30' | '30+'
  scroll_depth: ['page', 'pct'],          // pct = '25' | '50' | '75' | '100'
  rage_click: ['page', 'zone'],
  signup_step: ['surface', 'step'],       // step = focus | submit | error | confirmed (no surface). Never the address.
  practice_step: ['set', 'step', 'n'],    // step = start | reveal | next | done
  saved_toggle: ['posting', 'state'],     // state = saved | unsaved | applied | unapplied
  calendar_add: ['hospital', 'via'],      // via = ics | google
  guide_click: [],
  return_visit_estimate: [],
  // The pass. `from` is the place the reader came from (one of a fixed list), never who they are.
  pass_viewed: ['from'],
  purchase_started: ['from'],
  purchase_completed: [],
  // purchase_cancelled is the iPhone app's (StoreKit reports a real cancel). The web cannot tell one from a slow webhook.
  purchase_failed: [],
  purchase_restored: [],
};

// Long enough for every page path and set id the site has (the longest is under 60), so scripts/hotzones.mjs can match them.
const MAX_VALUE = 100;

export function track(name, props = {}) {
  if (!(name in ALLOWED)) return;
  const clean = {};
  for (const k of ALLOWED[name]) if (props[k] != null) clean[k] = String(props[k]).slice(0, MAX_VALUE);
  if (!enabled) { if (CONFIG.DEBUG) console.info('[analytics]', name, clean); return; }
  const send = () => window.umami && window.umami.track(name, clean);
  if (window.umami) send(); else setTimeout(send, 1500);
}

/**
 * At most one event per day, only if this browser visited on an earlier date. The first page of a tab keeps the
 * day before it in et_prev_visit_day ('' on a first visit), so "new since your last visit" survives the update.
 */
export function markVisit(todayIso) {
  try {
    const last = localStorage.getItem('et_last_visit_day');
    if (sessionStorage.getItem('et_prev_visit_day') === null) sessionStorage.setItem('et_prev_visit_day', last || '');
    if (last && last !== todayIso) track('return_visit_estimate');
    localStorage.setItem('et_last_visit_day', todayIso);
  } catch { /* private mode: ignore */ }
}

const DWELL = [[30, '30+'], [10, '10-30'], [3, '3-10'], [1, '1-3']]; // seconds in view -> the bucket sent
const RAGE = { clicks: 3, ms: 700, px: 30 };

/**
 * Where readers go on this page, from one set of listeners. Every event carries the zone ([data-zone]), never
 * text: an element is named by its data-track value or its tag, and no input value is ever read.
 *   ui_click      a click on a link, button, summary or [data-track]
 *   zone_view     once per zone name, when half of it (or half the screen) shows it; zones drawn later count too
 *   zone_dwell    on leaving or hiding the page: seconds each zone was in view while the tab was visible, as a bucket
 *   scroll_depth  once each at 25, 50, 75 and 100 percent of the page, only after the reader scrolls it
 *   rage_click    3 clicks in 700 ms within 30 px, not counting clicks that select plain text (a triple-click)
 */
function watchPage() {
  const page = location.pathname;
  const zoneOf = (el) => el.closest('[data-zone]')?.dataset.zone;

  let recent = [];
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const zone = zoneOf(event.target);
    // A pointer click (a key press has no position). Clicks on plain text that select it are a triple-click to copy,
    // not rage; on a link or button they still count (a double-click there selects a word too).
    const selecting = document.getSelection()?.isCollapsed === false && !event.target.closest('a, button, summary, label');
    if (event.detail && !selecting) {
      recent = recent.filter((c) => event.timeStamp - c.t < RAGE.ms && Math.hypot(event.clientX - c.x, event.clientY - c.y) < RAGE.px);
      recent.push({ t: event.timeStamp, x: event.clientX, y: event.clientY });
      if (recent.length >= RAGE.clicks) { track('rage_click', { page, zone }); recent = []; }
    }
    const el = event.target.closest('a, button, summary, [data-track]');
    if (!el) return;
    const hospital = el.closest('[data-hospital]')?.dataset.hospital;
    track('ui_click', { page, zone, el: el.dataset.track || el.tagName.toLowerCase(), hospital });
    const href = el.getAttribute('href') || '';
    if (href.startsWith('/cal/') || href.endsWith('.ics')) track('calendar_add', { hospital, via: 'ics' });
    if (/^\/(guides?|what-is-a-clinical-extern-ontario)([/?#]|$)/.test(href)) track('guide_click');
  }, true);

  // Dwell: `shown` holds the zone elements in view; count() adds the time since the last count to each zone name,
  // if the tab was visible for it. A tab left hidden and then closed adds nothing.
  const shown = new Set();
  const viewed = new Set();
  let time = {};
  let last = performance.now();
  let visible = document.visibilityState === 'visible';
  const count = () => {
    const now = performance.now();
    if (visible) for (const zone of new Set([...shown].map((el) => el.dataset.zone))) time[zone] = (time[zone] || 0) + now - last;
    last = now;
  };
  // ponytail: thresholds every 10% catch "half the screen" for zones up to 10 screens tall; add steps if one is taller.
  const io = new IntersectionObserver((entries) => {
    count();
    for (const { target, intersectionRatio, intersectionRect } of entries) {
      if (intersectionRatio < 0.5 && intersectionRect.height < innerHeight / 2) { shown.delete(target); continue; }
      shown.add(target);
      const zone = target.dataset.zone;
      if (!viewed.has(zone)) { viewed.add(zone); track('zone_view', { page, zone }); }
    }
  }, { threshold: Array.from({ length: 11 }, (_, i) => i / 10) });
  // Zones on the page now, and any drawn later (home.js redraws the peek card and "Not open right now").
  const observe = (node) => { if (node instanceof Element) for (const el of [node, ...node.querySelectorAll('[data-zone]')]) if (el.matches('[data-zone]')) io.observe(el); };
  observe(document.body);
  new MutationObserver((changes) => { for (const change of changes) change.addedNodes.forEach(observe); }).observe(document.body, { childList: true, subtree: true });
  const flush = () => {
    count();
    for (const [zone, ms] of Object.entries(time)) {
      const secs = DWELL.find(([min]) => ms / 1000 >= min)?.[1];
      if (secs) track('zone_dwell', { page, zone, secs });
    }
    time = {};
  };
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { count(); visible = document.visibilityState === 'visible'; if (!visible) flush(); });

  // Only a scroll sends a depth, so a short page (or one still loading) sends none on load.
  const marks = [25, 50, 75, 100];
  const depth = () => {
    const { scrollHeight } = document.documentElement;
    if (scrollHeight <= innerHeight) return; // a page that cannot scroll
    const pct = Math.round(((scrollY + innerHeight) / scrollHeight) * 100);
    while (marks.length && pct >= marks[0]) track('scroll_depth', { page, pct: marks.shift() });
  };
  addEventListener('scroll', depth, { passive: true });
}
