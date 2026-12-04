// Loaded on every page when a flagged feature is on: analytics, the header's signed-in state and the email
// signup forms. It also holds the small helpers the page modules share. No dependency, same-origin requests only.
import { initAnalytics, track } from './analytics.js';
import { CONTRACT as C } from './contract.js';

export { C, track };

/** GET with no body, POST with one. Always resolves: { ok, status, data }. */
export async function api(path, body) {
  try {
    const res = await fetch(path, body === undefined
      ? { credentials: 'same-origin' }
      : { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    return { ok: res.ok, status: res.status, data: data && typeof data === 'object' ? data : {} };
  } catch {
    return { ok: false, status: 0, data: {} };
  }
}

const SIGNED_OUT = { signedIn: false, hasPass: false };
let asked = null;
/** Who is signed in and whether the pass is on: { signedIn, email?, hasPass }. One request per page unless `fresh`. */
export function entitlement(fresh = false) {
  if (!asked || fresh) asked = C.flags.pass ? api('/api/entitlement').then((r) => (r.ok ? r.data : SIGNED_OUT)) : Promise.resolve(SIGNED_OUT);
  return asked;
}

/** Shows the parts of `root` marked data-when="<state> ..." for this state and hides the rest. */
export function show(root, state) {
  root.dataset.state = state;
  for (const el of root.querySelectorAll('[data-when]')) el.hidden = !el.dataset.when.split(' ').includes(state);
}

/** Values kept for this tab only (the address just typed, a checkout in progress). Never sent to analytics. */
export const store = {
  get(key) { try { return sessionStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { sessionStorage.setItem(key, value); } catch { /* private mode */ } },
  del(key) { try { sessionStorage.removeItem(key); } catch { /* private mode */ } },
};

export const fillEmail = (root, email) => { if (email) for (const el of root.querySelectorAll('[data-email]')) el.textContent = email; };

/** The server could not send the email (503 email_not_sent): our problem, not the reader's address. */
export const notSent = (r) => r.status === 503 && r.data.error === 'email_not_sent';

initAnalytics();

// Header: a pass holder sees "PASS ACTIVE" where "Sign in" was. Anyone signed in gets a "Sign out" link.
if (C.flags.pass) {
  entitlement().then((e) => {
    if (e.hasPass) {
      for (const a of document.querySelectorAll('[data-nav="signIn"]')) {
        a.textContent = C.web.nav.passActive;
        a.href = '/pass/active';
        a.removeAttribute('aria-current');
        if (!a.classList.contains('tlink')) a.className = 'badge pass';
      }
      for (const a of document.querySelectorAll('[data-nav="pass"]:not([aria-current])')) a.hidden = true;
    }
    // Signed in without a pass: "Sign in" no longer fits, so the header link signs out instead.
    if (e.signedIn && !e.hasPass) {
      for (const a of document.querySelectorAll('[data-nav="signIn"]')) {
        a.textContent = C.web.nav.signOut;
        a.href = '/';
        a.removeAttribute('aria-current');
        a.addEventListener('click', async (event) => { event.preventDefault(); await api('/api/auth/sign-out', {}); location.assign('/'); });
      }
    }
    for (const button of document.querySelectorAll('[data-sign-out]')) {
      button.hidden = !e.signedIn;
      button.addEventListener('click', async () => { await api('/api/auth/sign-out', {}); location.assign('/'); });
    }
  });
}

// Signup forms: pressing the button is the consent. The address goes to our own server and nowhere else.
// signup_step names the form and the step (focus once, submit, error), never what was typed.
for (const form of document.querySelectorAll('form[data-signup]')) {
  const surface = form.dataset.signup;
  form.addEventListener('focusin', () => track('signup_step', { surface, step: 'focus' }), { once: true });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = form.querySelector('input[type="email"]');
    const msg = form.parentElement.querySelector('[data-signup-msg]');
    const email = input.value.trim();
    const fail = (text = C.web.signupFailed) => { track('signup_step', { surface, step: 'error' }); msg.textContent = text; msg.hidden = false; input.focus(); };
    if (!email || !input.checkValidity()) return fail();
    const button = form.querySelector('button');
    button.disabled = true;
    track('signup_step', { surface, step: 'submit' });
    // A "follow this hospital" field, when the form has one: a hidden input, or a checkbox that counts only when ticked.
    const follow = form.querySelector('input[name="follow"]');
    const followed = follow && (follow.type !== 'checkbox' || follow.checked) && follow.value;
    const r = await api('/api/signup', { email, surface, consentVersion: C.email.consentVersion, ...(followed ? { follow: followed } : {}) });
    button.disabled = false;
    if (!r.ok) return fail(notSent(r) ? C.web.emailNotSent : C.web.signupFailed);
    store.set('ei_signup_email', email);
    location.assign('/email/sent');
  });
}
