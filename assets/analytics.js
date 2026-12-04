// Analytics wrapper (Umami). OFF until a website id is set in config.js, so nothing is sent locally.
// Privacy rules:
// - never send the student's program, year, BCLS answer or any combination of them;
// - no identifiers; Umami is cookieless;
// - "return visit" is an estimate from a localStorage date flag, never an ID.
import { CONFIG } from './config.js';

const enabled = Boolean(CONFIG.UMAMI_WEBSITE_ID && CONFIG.UMAMI_SRC);

export function initAnalytics() {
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
  if (CONFIG.UMAMI_DOMAINS) s.dataset.domains = CONFIG.UMAMI_DOMAINS; // only count on the real domain
  document.head.appendChild(s);
}

// Browser storage. Every key lives on this device only and is never sent. /privacy must list each one.
//   et_last_visit_day  'YYYY-MM-DD'                                          markVisit, below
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
  signup_step: ['surface', 'step'],       // step = focus | submit | error | confirmed. Never the address.
  practice_step: ['set', 'step', 'n'],    // step = start | reveal | next | done
  saved_toggle: ['posting', 'state'],     // state = saved | unsaved | applied | unapplied
  calendar_add: ['hospital', 'via'],      // via = ics | google
  feedback: ['helped'],
  guide_click: [],
  return_visit_estimate: [],
  // The pass. `from` is the place the reader came from (one of a fixed list), never who they are.
  pass_viewed: ['from'],
  purchase_started: ['from'],
  purchase_completed: [],
  purchase_cancelled: [],
  purchase_failed: [],
  purchase_restored: [],
};

export function track(name, props = {}) {
  if (!(name in ALLOWED)) return;
  const clean = {};
  for (const k of ALLOWED[name]) if (props[k] != null) clean[k] = String(props[k]).slice(0, 40);
  if (!enabled) { if (CONFIG.DEBUG) console.info('[analytics]', name, clean); return; }
  const send = () => window.umami && window.umami.track(name, clean);
  if (window.umami) send(); else setTimeout(send, 1500);
}

/** At most one event per day, only if this browser visited on an earlier date. */
export function markVisit(todayIso) {
  try {
    const last = localStorage.getItem('et_last_visit_day');
    if (last && last !== todayIso) track('return_visit_estimate');
    localStorage.setItem('et_last_visit_day', todayIso);
  } catch { /* private mode: ignore */ }
}
