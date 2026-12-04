// Optional click and scroll heatmaps through PostHog. Shipped only when the owner builds with EI_HEATMAP=1 and a
// POSTHOG_KEY (scripts/flags.mjs, isHeatmapOn). scripts/build-dist.mjs fills in the three values below and puts
// this module on every page except /sign-in, /pass* and /email*.
// Privacy: nothing loads under Do Not Track or off the real domain; no cookies or browser storage (persistence
// 'memory', so every page load is a new anonymous visitor); no session recording; inputs are masked.
const KEY = 'POSTHOG_KEY';
const HOST = 'POSTHOG_HOST';
const DOMAINS = 'SITE_DOMAINS';

function load() {
  const script = document.createElement('script');
  script.src = `${HOST.replace('.i.posthog.com', '-assets.i.posthog.com')}/static/array.js`;
  script.onload = () => window.posthog.init(KEY, {
    api_host: HOST,
    persistence: 'memory',
    capture_heatmaps: true,          // where readers click and how far they scroll
    disable_session_recording: true, // even if recording is turned on in the PostHog project
    session_recording: { maskAllInputs: true },
  });
  document.head.appendChild(script);
}

if (navigator.doNotTrack !== '1' && DOMAINS.split(',').includes(location.hostname)) {
  (window.requestIdleCallback || ((fn) => setTimeout(fn, 2000)))(load);
}
