// The email-list pages. /email/sent shows the address just typed. /email/confirmed posts the token from the
// emailed link (opening the link alone confirms nothing). /email/unsubscribe posts the token on one click.
import { api, show, store, fillEmail, track } from './site.js';

const token = new URLSearchParams(location.search).get('t') || '';

if (document.querySelector('.sent')) fillEmail(document, store.get('ei_signup_email'));

const confirm = document.getElementById('confirm');
if (confirm) {
  if (!token) show(confirm, 'failed');
  else api('/api/signup/confirm', { token }).then((r) => {
    fillEmail(confirm, r.data.email);
    show(confirm, r.ok ? 'ok' : 'failed');
    if (r.ok) track('signup_step', { step: 'confirmed' }); // the link carries no form name, so no surface
  });
}

const unsubscribe = document.getElementById('unsubscribe');
if (unsubscribe) {
  if (!token) show(unsubscribe, 'notoken');
  else unsubscribe.querySelector('#unsubscribe-go').addEventListener('click', async () => {
    const r = await api('/api/unsubscribe', { token });
    show(unsubscribe, r.ok ? 'done' : 'failed');
  });
}
