// Home page. The lists are already in the HTML, drawn by the build. This redraws them from the feed for the
// reader's own Ontario date, with the same renderer, so a closing date that has passed or a check that has
// gone old shows correctly however old the cached page is. It also runs the filter chips, the Save and Applied
// toggles, "new since your last visit" and the apply panel. Everything it remembers stays in this browser.
import { ontarioToday } from './logic.js';
import { homeLists, homePeek, checkLine, fill, monthDay, paintMarks, flipMark, showApplyPanel } from './render.js';
import { CONTRACT as C } from './contract.js';
import { track, markVisit } from './analytics.js';

const results = document.getElementById('results');
const panel = document.querySelector('[data-zone="apply_panel"]');
const today = ontarioToday();
// The day of the reader's last visit: this tab's saved copy (et_prev_visit_day) when there is one, else the stored
// visit day, read before markVisit moves it to today.
const prev = (() => { try { return sessionStorage.getItem('et_prev_visit_day') || localStorage.getItem('et_last_visit_day'); } catch { return null; } })();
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
  for (const fold of results.querySelectorAll('details.notopen')) fold.hidden = key !== 'all';
}

/** Draws what this browser knows: Save and Applied, the Saved chip, and the postings new since the last visit. */
function decorate() {
  const marks = paintMarks(results);
  const ids = (els) => new Set([...els].map((el) => el.dataset.posting || el.closest('[data-posting]').dataset.posting));
  for (const row of results.querySelectorAll('[data-posting][data-tags]')) {
    const tags = row.dataset.tags.split(' ').filter((t) => t !== 'saved');
    row.dataset.tags = [...tags, ...(marks[row.dataset.posting]?.saved ? ['saved'] : [])].join(' ');
  }
  // The Saved filter shows saved postings that are open or pools (applyFilter), so the chip counts only those.
  const saved = ids(results.querySelectorAll('[data-tags~="saved"][data-tags~="open"], [data-tags~="saved"][data-tags~="pools"]')).size;
  const chip = results.querySelector('.chip[data-filter="saved"]');
  if (chip) {
    chip.textContent = `${C.web.savedChip} ${saved}`;
    chip.disabled = !saved;
    if (chip.classList.contains('on')) applyFilter(saved ? 'saved' : 'all'); // unsaving the last one goes back to All
  }
  const fresh = [...results.querySelectorAll('[data-since]')].filter((b) => { b.hidden = !(prev && b.dataset.since > prev); return !b.hidden; });
  const line = document.getElementById('since');
  if (line) {
    line.hidden = !fresh.length;
    line.textContent = fresh.length ? fill(C.web.sinceLine, { n: ids(fresh).size, date: monthDay(prev) }) : '';
  }
}
decorate();

/** The apply panel goes in a row right under the posting the reader just opened. */
function openPanel(link) {
  showApplyPanel(link, panel, C);
  let row = panel.closest('tr');
  if (!row) {
    row = document.createElement('tr');
    row.className = 'apply-row';
    const cell = row.insertCell();
    cell.colSpan = 5;
    cell.append(panel);
  }
  link.closest('tr').after(row);
}

results.addEventListener('click', (event) => {
  const chip = event.target.closest('.chip');
  if (chip) { applyFilter(chip.dataset.filter); track('filter_used', { field: chip.dataset.filter }); return; }
  const mark = event.target.closest('[data-save], [data-applied]');
  if (mark) { track('saved_toggle', flipMark(mark, today)); decorate(); return; }
  const out = event.target.closest('a[data-out]');
  if (out) track('posting_click', { hospital: out.dataset.hospital, posting: out.closest('[data-posting]')?.dataset.posting, type: out.dataset.out });
  if (out?.matches('[data-apply]') && panel) openPanel(out);
});

fetch('/feed/v1/postings.json').then((res) => (res.ok ? res.json() : null)).then((feed) => {
  if (!feed || !Array.isArray(feed.postings)) return;
  if (feed.as_of === results.dataset.asOf && today === results.dataset.asOf) return; // the page is already right for today
  // The phone signup form sits between the live and the closed groups. Keep the same node (its submit handler
  // is already attached) and put it back in its slot after the redraw. The apply panel's form moves out first.
  const signup = document.getElementById('signup');
  if (panel && results.contains(panel)) { results.after(panel); panel.hidden = true; }
  results.innerHTML = homeLists(feed, today, C, { poolGuide: results.dataset.poolGuide, flags: C.flags, between: signup ? '<div id="signup-slot"></div>' : '' });
  if (signup) results.querySelector('#signup-slot').replaceWith(signup);
  results.dataset.asOf = today;
  decorate();
  const peek = document.querySelector('#peek .peek');
  if (peek) peek.outerHTML = homePeek(feed, today, C);
  const line = document.getElementById('check-line');
  if (line) line.textContent = `· ${checkLine(feed, today, C, true)}`;
}).catch(() => { /* the static lists stay */ });
