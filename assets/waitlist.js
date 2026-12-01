// NCLEX-RN waitlist page: sends the form to /api/waitlist (functions/api/waitlist.js), which stores it in Cloudflare D1.
import { initAnalytics, track } from './analytics.js';

initAnalytics();
track('waitlist_view');

const utmSource = u => { try { return new URL(u).searchParams.get('utm_source') || ''; } catch { return ''; } };
// Most visitors arrive from the home page, where the short links (/t1, /i1, ...) put the UTM tags.
const source = utmSource(location.href) || (document.referrer.startsWith(location.origin + '/') ? utmSource(document.referrer) : '');

const form = document.getElementById('waitlist');
const status = document.getElementById('wl-status');
form.addEventListener('submit', async ev => {
  ev.preventDefault(); // runs only after the browser's own checks (email format, a price picked) pass
  const button = form.querySelector('button');
  const body = { email: form.email.value, price: form.price.value, utm_source: source };
  button.disabled = true;
  status.textContent = 'Saving…';
  try {
    const res = await fetch('/api/waitlist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(String(res.status));
    track('waitlist_submit', { price: body.price });
    document.getElementById('wl-fields').hidden = true;
    status.textContent = "You're on the list. We'll email you once when NCLEX-RN prep launches.";
  } catch {
    button.disabled = false;
    status.textContent = "Sorry, that didn't save. Please try again in a minute.";
  }
});
