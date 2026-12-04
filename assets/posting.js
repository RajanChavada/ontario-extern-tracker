// Posting page. The build drew the posting for its own day. On a later day this redraws it from the feed with
// the same renderer, so "Open", the days left and the stale banner are right for the reader's date.
import { ontarioToday } from './logic.js';
import { postingMain } from './render.js';
import { CONTRACT as C } from './contract.js';
import { track } from './analytics.js';

const main = document.getElementById('posting-main');
const today = ontarioToday();

main.addEventListener('click', (event) => {
  const out = event.target.closest('a[data-out]');
  if (out) track('posting_click', { hospital: out.dataset.hospital, posting: main.dataset.posting, type: out.dataset.out });
});

if (today !== main.dataset.asOf) {
  fetch('/feed/v1/postings.json').then((res) => (res.ok ? res.json() : null)).then((feed) => {
    const posting = feed?.postings?.find((p) => p.id === main.dataset.posting);
    if (!posting) return;
    const hospital = feed.hospitals.find((h) => h.id === posting.hospital_id);
    main.innerHTML = postingMain(posting, hospital, feed, today, C, { cal: main.dataset.cal, contact: main.dataset.contact });
    main.dataset.asOf = today;
  }).catch(() => { /* the static posting stays */ });
}
