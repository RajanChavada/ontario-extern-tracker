// Posting page. The build drew the posting for its own day. On a later day this redraws it from the feed with
// the same renderer, so "Open", the days left and the stale banner are right for the reader's date. It also runs
// the Save and Applied toggles (this browser only) and the apply panel.
import { ontarioToday } from './logic.js';
import { postingMain, paintMarks, flipMark, showApplyPanel } from './render.js';
import { CONTRACT as C } from './contract.js';
import { track } from './analytics.js';

const main = document.getElementById('posting-main');
const panel = document.querySelector('[data-zone="apply_panel"]');
const today = ontarioToday();
paintMarks(main);

main.addEventListener('click', (event) => {
  const mark = event.target.closest('[data-save], [data-applied]');
  if (mark) { track('saved_toggle', flipMark(mark, today)); return; }
  const out = event.target.closest('a[data-out]');
  if (out) track('posting_click', { hospital: out.dataset.hospital, posting: main.dataset.posting, type: out.dataset.out });
  if (out?.matches('[data-apply]') && panel) {
    showApplyPanel(out, panel, C);
    const note = out.nextElementSibling?.matches('.pnote') ? out.nextElementSibling : out;
    note.after(panel);
  }
});

if (today !== main.dataset.asOf) {
  fetch('/feed/v1/postings.json').then((res) => (res.ok ? res.json() : null)).then((feed) => {
    const posting = feed?.postings?.find((p) => p.id === main.dataset.posting);
    if (!posting) return;
    const hospital = feed.hospitals.find((h) => h.id === posting.hospital_id);
    if (panel && main.contains(panel)) main.after(panel); // keep the panel's form (and its submit handler) out of the redraw
    main.innerHTML = postingMain(posting, hospital, feed, today, C, { cal: main.dataset.cal, contact: main.dataset.contact });
    main.dataset.asOf = today;
    paintMarks(main);
  }).catch(() => { /* the static posting stays */ });
}
