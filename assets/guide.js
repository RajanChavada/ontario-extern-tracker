// /guide. Everyone sees the headings and the one free section, written into the page by the build. The rest of the
// guide is drawn only when the server replies access: 'full'; no locked section is in any file of the site.
import { C, api } from './site.js';
import { esc, fill } from './render.js';

const $ = (id) => document.getElementById(id);

api('/api/guide').then((r) => {
  const guide = r.ok && r.data.access === 'full' ? r.data.guide : null;
  // A server error is not "no pass": say the guide did not load, and keep the free part on screen.
  if (!r.ok) {
    $('guide').dataset.state = 'error';
    $('guide-msg').textContent = C.web.guideError;
    return;
  }
  $('guide').dataset.state = guide ? 'full' : 'none';
  if (!guide) {
    $('guide-msg').textContent = fill(C.web.guideLocked, { n: document.querySelectorAll('#guide-outline .guide-toc li').length });
    $('guide-locked').hidden = false;
    return;
  }
  $('guide-msg').hidden = true;
  $('guide-outline').hidden = true;
  $('guide-body').innerHTML = guide.sections.map((s) => `<h2 class="grp-h">${esc(s.heading)}</h2>${s.blocks.map((b) => (
    b.list ? `<ul class="w-list">${b.list.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : `<p class="mt8">${esc(b.text)}</p>`
  )).join('')}`).join('');
});
