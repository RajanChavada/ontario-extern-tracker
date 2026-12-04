// /sign-in: an email, then the 6-digit code we send to it. No password. Sign-in exists only for the pass.
import { C, api, show, store, track, notSent } from './site.js';

const root = document.getElementById('signin');
const emailInput = root.querySelector('#signin-email');
const shown = root.querySelector('#signin-email-shown');
const code = root.querySelector('#signin-code');
const msg = root.querySelector('#signin-msg');
const boxes = [...root.querySelectorAll('.code span')];
// Only a path on this site is followed after sign-in.
const wanted = new URLSearchParams(location.search).get('next') || '';
const next = /^\/(?!\/)[A-Za-z0-9\-/?=&_.]*$/.test(wanted) ? wanted : '';
let address = '';
// Sent here by Buy: the page says what happens next ("Confirm your email, then pay").
if (next === '/pass') for (const el of document.querySelectorAll('[data-title]')) el.hidden = el.dataset.title !== 'pay';

const say = (text) => { msg.textContent = text; msg.hidden = !text; };
function paint() {
  code.value = code.value.replace(/\D/g, '').slice(0, boxes.length);
  boxes.forEach((box, i) => { box.textContent = code.value[i] || ''; box.classList.toggle('cur', i === Math.min(code.value.length, boxes.length - 1)); });
}
code.addEventListener('input', paint);

async function sendCode(email) {
  say('');
  const r = await api('/api/auth/request-code', { email });
  if (!r.ok) { say(notSent(r) ? C.web.emailNotSent : C.web.signInFailed); return; }
  address = email;
  shown.value = email;
  code.value = '';
  paint();
  show(root, 'code');
  code.focus();
}

root.querySelector('#email-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const email = emailInput.value.trim();
  if (!email || !emailInput.checkValidity()) { say(C.web.signInFailed); emailInput.focus(); return; }
  sendCode(email);
});
root.querySelector('#change-email').addEventListener('click', () => { say(''); show(root, 'email'); emailInput.focus(); });
root.querySelector('#resend').addEventListener('click', () => sendCode(address));

root.querySelector('#code-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const r = await api('/api/auth/verify-code', { email: address, code: code.value, client: 'web' });
  if (!r.ok) { say(C.web.signInBadCode); code.value = ''; paint(); code.focus(); return; }
  store.del('ei_signin_email');
  if (r.data.hasPass) { track('purchase_restored'); location.assign(next && next !== '/pass' ? next : '/pass/active'); return; }
  if (next) { location.assign(next); return; }
  say('');
  show(root, 'nopass');
});

// Arriving from the pass page with an address already typed: send the code straight away.
const typed = store.get('ei_signin_email');
if (typed) { emailInput.value = typed; sendCode(typed); }
