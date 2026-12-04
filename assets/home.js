// Home page. The lists are already in the HTML, drawn by the build. This redraws them from the feed for the
// reader's own Ontario date, with the same renderer, so a closing date that has passed or a check that has
// gone old shows correctly however old the cached page is. It also runs the filter chips.
import { ontarioToday } from './logic.js';
import { homeLists, homePeek, checkLine } from './render.js';
import { CONTRACT as C } from './contract.js';
import { track, markVisit } from './analytics.js';

const results = document.getElementById('results');
const today = ontarioToday();
markVisit(today);

function applyFilter(key) {
  for (const chip of results.querySelectorAll('.chip')) {
    const on = chip.dataset.filter === key;
    chip.classList.toggle('on', on);
    chip.setAttribute('aria-pressed', String(on));
  }
  for (const row of results.querySelectorAll('[data-tags]')) {
    const tags = row.dataset.tags.split(' ');
    row.hidden = key !== 'all' && !((tags.includes('open') || tags.includes('pools')) && tags.includes(key));
  }
  for (const group of results.querySelectorAll('.grp')) group.hidden = key !== 'all' && ![...group.querySelectorAll('tr[data-tags]')].some((row) => !row.hidden);
}

results.addEventListener('click', (event) => {
  const chip = event.target.closest('.chip');
  if (chip) { applyFilter(chip.dataset.filter); track('filter_used', { field: chip.dataset.filter }); return; }
  const out = event.target.closest('a[data-out]');
  if (out) track('posting_click', { hospital: out.dataset.hospital, posting: out.closest('[data-posting]')?.dataset.posting, type: out.dataset.out });
});

fetch('/feed/v1/postings.json').then((res) => (res.ok ? res.json() : null)).then((feed) => {
  if (!feed || !Array.isArray(feed.postings)) return;
  if (feed.as_of === results.dataset.asOf && today === results.dataset.asOf) return; // the page is already right for today
  // The phone signup form sits between the live and the closed groups. Keep the same node (its submit handler
  // is already attached) and put it back in its slot after the redraw.
  const signup = document.getElementById('signup');
  results.innerHTML = homeLists(feed, today, C, { poolGuide: results.dataset.poolGuide, flags: C.flags, between: signup ? '<div id="signup-slot"></div>' : '' });
  if (signup) results.querySelector('#signup-slot').replaceWith(signup);
  results.dataset.asOf = today;
  const peek = document.querySelector('#peek .peek');
  if (peek) peek.outerHTML = homePeek(feed, today, C);
  const line = document.getElementById('check-line');
  if (line) line.textContent = `· ${checkLine(feed, today, C, true)}`;
}).catch(() => { /* the static lists stay */ });
