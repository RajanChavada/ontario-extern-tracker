// Optional click and scroll heatmaps through PostHog. Shipped only when the owner builds with EI_HEATMAP=1 and a
// POSTHOG_KEY (scripts/flags.mjs, isHeatmapOn). scripts/build-dist.mjs fills in the three values below and puts
// this module on every page except /sign-in, /pass* and /email*.
// Privacy: heatmaps only (no autocapture, no rage or dead clicks, no session recording; element text and attributes
// masked). Nothing loads under Do Not Track, off the real domain, or once the reader turned it off on /privacy
// (et_no_heatmap = '1' in localStorage). PostHog itself keeps nothing in the browser (persistence 'memory'), so
// every page load is a new anonymous visitor.
const KEY = 'POSTHOG_KEY';
const HOST = 'POSTHOG_HOST';
const DOMAINS = 'SITE_DOMAINS';
const OFF = 'et_no_heatmap';

const isOff = () => { try { return localStorage.getItem(OFF) === '1'; } catch { return false; } };

function load() {
  const script = document.createElement('script');
  script.src = `${HOST.replace('.i.posthog.com', '-assets.i.posthog.com')}/static/array.js`;
  // Heatmaps do not need autocapture; the scroll map reads the page-leave events (capture_pageview stays on).
  script.onload = () => window.posthog.init(KEY, {
    api_host: HOST,
    persistence: 'memory',
    capture_heatmaps: true,          // where readers click and how far they scroll
    autocapture: false,
    rageclick: false,
    capture_dead_clicks: false,
    mask_all_text: true,
    mask_all_element_attributes: true,
    disable_session_recording: true, // even if recording is turned on in the PostHog project
  });
  document.head.appendChild(script);
}

// The opt-out button on /privacy (hidden until this runs). The page that holds it never loads the heatmap, so
// pressing it takes effect at once; pressing it again turns heatmaps back on.
const toggle = document.getElementById('heatmap-optout');
if (toggle) {
  const paint = () => toggle.setAttribute('aria-pressed', String(isOff()));
  toggle.addEventListener('click', () => {
    try { if (isOff()) localStorage.removeItem(OFF); else localStorage.setItem(OFF, '1'); } catch { /* storage blocked */ }
    paint();
  });
  paint();
  toggle.hidden = false;
} else if (!isOff() && navigator.doNotTrack !== '1' && DOMAINS.split(',').includes(location.hostname)) {
  (window.requestIdleCallback || ((fn) => setTimeout(fn, 2000)))(load);
}
