// Practice-question cards on a posting page and on a hospital's questions page. The cards are static and show
// the free sample. For a pass holder the "Get the pass" buttons become a link to the whole set.
import { C, entitlement } from './site.js';

entitlement().then((e) => {
  if (!e.hasPass) return;
  for (const cta of document.querySelectorAll('a[data-pass-cta]')) {
    const set = cta.dataset.set || cta.closest('[data-question-set]')?.dataset.questionSet;
    if (!set) { cta.hidden = true; continue; } // a holder needs no "Get the pass" button
    cta.textContent = C.pass.buttons.openQuestions;
    cta.href = `/practice?set=${encodeURIComponent(set)}`;
  }
});
