// /pass and /pass/active. Buying is a redirect to Stripe's own checkout page: no card field and no Stripe
// script is ever on this site. Only the server's webhook turns a pass on, so /pass/active asks the server.
import { C, api, entitlement, show, store, track, fillEmail, notSent } from './site.js';

const CHECKOUT = 'ei_checkout'; // set when the reader leaves for Stripe, so the return can be told apart
const BUY = 'ei_buy';           // set when the reader pressed Buy and must sign in first
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function passPage(page) {
  const from = new URLSearchParams(location.search).get('from');
  const known = C.analytics.passViewedFrom.includes(from) ? from : null;
  track('pass_viewed', { from: known });
  const msg = page.querySelector('#pass-msg');
  const email = page.querySelector('#pass-email');
  const buy = page.querySelector('#buy');
  const say = (text) => { msg.textContent = text; msg.hidden = false; };

  const e = await entitlement();
  if (e.hasPass) { location.replace('/pass/active'); return; }
  // A late webhook can still be in flight. Wait on /pass/active instead of saying nothing was charged.
  if (store.get(CHECKOUT)) { location.replace('/pass/active'); return; }
  if (e.signedIn && e.email) { email.value = e.email; email.readOnly = true; }

  const checkout = async () => {
    buy.disabled = true;
    track('purchase_started', { from: known });
    const r = await api('/api/checkout', {});
    if (r.ok && typeof r.data.url === 'string') { store.set(CHECKOUT, '1'); location.assign(r.data.url); return; }
    if (r.status === 409) { location.assign('/pass/active'); return; }
    buy.disabled = false;
    track('purchase_failed');
    say(C.web.passCheckoutFailed);
  };
  // Back from signing in after pressing Buy: go on to the checkout page, as the reader asked.
  if (e.signedIn && store.get(BUY)) { store.del(BUY); checkout(); return; }
  store.del(BUY);

  page.querySelector('#buy-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const address = email.value.trim();
    const valid = Boolean(address) && email.checkValidity();
    // Signed out, Buy always goes on to sign-in (the address is only a head start there). Signed in, it must be valid.
    if (!valid && e.signedIn) { say(C.web.signupFailed); email.focus(); return; }
    if (e.signedIn) { checkout(); return; }
    if (valid) store.set('ei_signin_email', address);
    store.set(BUY, '1');
    location.assign('/sign-in?next=/pass');
  });
}

async function activePage(page) {
  const paid = Boolean(store.get(CHECKOUT));
  let e = await entitlement();
  for (let i = 0; paid && !e.hasPass && i < 15; i += 1) { await sleep(2000); e = await entitlement(true); }
  // Back from Stripe with no pass after the wait: Stripe's cancel link (or Back) brought the reader here through /pass.
  // No purchase_cancelled here: a slow webhook looks the same. Abandoned checkouts = purchase_started - purchase_completed.
  if (!e.hasPass) { show(page, paid && e.signedIn ? 'waiting' : 'none'); return; }
  if (paid) {
    store.del(CHECKOUT);
    track('purchase_completed');
    for (const el of page.querySelectorAll('[data-paid]')) el.hidden = false;
  }
  fillEmail(page, e.email);
  if (e.email) page.querySelector('[data-signed-in-as]').textContent = C.web.signedInAs.replace('{email}', e.email);
  show(page, 'active');
  // The roundup, asked after paying: only a ticked box signs up, through the same signup route as every form.
  const form = page.querySelector('#roundup-form');
  if (form && e.email) form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const msg = form.querySelector('#roundup-msg');
    if (!form.querySelector('#roundup').checked) return;
    const r = await api('/api/signup', { email: e.email, surface: 'web-pass-checkbox', consentVersion: C.email.consentVersion });
    msg.textContent = r.ok ? C.web.roundupSaved : notSent(r) ? C.web.emailNotSent : C.web.signupFailed;
    msg.hidden = false;
  });
}

const pass = document.getElementById('pass-page');
const active = document.getElementById('pass-active');
if (pass) passPage(pass);
if (active) activePage(active);
