// /guide. Asks the server for the interview guide. It is drawn only when the reply says access: 'full'.
// No guide text is in this page or in any file of the site: it exists only in a 'full' reply.
import { C, api } from './site.js';
import { esc } from './render.js';

const $ = (id) => document.getElementById(id);

api('/api/guide').then((r) => {
  const guide = r.ok && r.data.access === 'full' ? r.data.guide : null;
  $('guide').dataset.state = guide ? 'full' : 'none';
  if (!guide) {
    $('guide-msg').textContent = C.web.guideLocked;
    $('guide-locked').hidden = false;
    return;
  }
  $('guide-msg').hidden = true;
  $('guide-body').innerHTML = guide.sections.map((s) => `<h2 class="grp-h">${esc(s.heading)}</h2>${s.blocks.map((b) => (
    b.list ? `<ul class="w-list">${b.list.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : `<p class="mt8">${esc(b.text)}</p>`
  )).join('')}`).join('');
});
