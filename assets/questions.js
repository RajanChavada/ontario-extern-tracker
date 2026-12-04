// Practice questions on the set pages, the /questions index and /practice (practice.js imports stepper()).
// - A [data-practice] flow shows one question at a time: "Question 1 of 4 free", a progress bar, Previous / Skip /
//   Next. Next shows once the answer is revealed. Without JS every card shows and each answer opens on its own.
// - Revealed answers are kept in this browser only (et_practice_v1, never sent) and open again on the next visit.
// - For a pass holder the "Get the pass" buttons become a link to the whole set.
import { C, entitlement, track } from './site.js';
import { esc, fill } from './render.js';

const W = C.web;
const KEY = 'et_practice_v1';

/** { [setId]: ids of the questions revealed in it }. Anything unreadable counts as nothing revealed. */
function progress() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY));
    return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
  } catch { return {}; }
}
const revealed = (p, set) => (Array.isArray(p[set]) ? p[set] : []);
function remember(set, q) {
  const p = progress();
  p[set] = [...revealed(p, set), q];
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage blocked: this visit only */ }
}

/**
 * Runs the one-at-a-time flow over the [data-q] cards in `root`. With a `button` it starts on that button's click
 * (/practice); without one it starts now. It first opens on the last revealed card, and on card 1 after a finish.
 * Sends practice_step events. Returns leave(): ends the flow with every card shown, as a finish does but without
 * the done event (/practice's category chips call it).
 */
export function stepper(root, { button } = {}) {
  const cards = [...root.querySelectorAll('[data-q]')];
  if (!cards.length) return;
  const $ = (sel) => root.querySelector(sel);
  const [line, bar, nav, prev, skip, next] = ['[data-step]', '[data-bar]', '[data-qnav]', '[data-prev]', '[data-skip]', '[data-next]'].map($);
  const intro = line.textContent;
  const last = cards.length - 1;
  const isOpen = (card) => !card.querySelector('details') || card.querySelector('details').open;
  let at = 0;
  let stepping = false;
  let started = false;
  let finished = false;
  const send = (step, card = cards[at]) => track('practice_step', { set: card.dataset.set, step, n: cards.indexOf(card) + 1 });
  const begin = (card) => { if (!started) { started = true; send('start', card); } };
  const finish = () => { if (!finished) { finished = true; send('done', cards[last]); } };

  const saved = progress();
  for (const [i, card] of cards.entries()) {
    const answer = card.querySelector('details');
    if (answer && revealed(saved, card.dataset.set).includes(card.dataset.q)) { answer.open = true; at = i; }
  }

  const locked = Number(root.dataset.locked) || 0;
  // "+N in the pass" is a pass mention: data-pass-cta hides it in pages the iPhone app opened (appmode.js).
  bar.innerHTML = cards.map(() => '<i></i>').join('') + (locked ? `<i class="more" data-pass-cta>${esc(fill(W.practiceBarLocked, { count: locked }))}</i>` : '');

  function show(i, focus) {
    at = i;
    cards.forEach((card, k) => { card.hidden = k !== i; bar.children[k].className = k === i ? 'on' : isOpen(card) ? 'done' : ''; });
    line.textContent = fill('free' in root.dataset ? W.practiceQuestionOfFree : W.practiceQuestionOf, { n: i + 1, total: cards.length });
    prev.hidden = i === 0;
    skip.hidden = isOpen(cards[i]);
    next.hidden = !skip.hidden;
    skip.textContent = i === last ? W.practiceFinish : W.practiceSkip;
    next.textContent = i === last ? W.practiceFinish : W.practiceNext;
    if (!cards[i].querySelector('.note')) {
      cards[i].querySelector('.try').insertAdjacentHTML('afterend', `<label class="note">${esc(W.practiceNotes)}<textarea rows="3"></textarea></label>`);
    }
    if (focus) cards[i].querySelector('.q').focus();
  }
  function start() {
    stepping = true;
    line.hidden = bar.hidden = nav.hidden = false;
    if (button) button.hidden = true;
    show(at, Boolean(button));
  }
  // After the last card: every card again, so the reader can look back, and focus on what comes next.
  function stop(done = true) {
    if (done) finish();
    stepping = false;
    at = 0; // "Start practice" again starts from the first card
    for (const card of cards) card.hidden = false;
    nav.hidden = bar.hidden = true;
    line.textContent = intro;
    line.hidden = !intro;
    if (button) button.hidden = false;
    if (done) (button || document.getElementById('qend'))?.focus();
  }
  const forward = () => { begin(cards[at]); if (at === last) return stop(); send('next'); show(at + 1, true); };
  skip.addEventListener('click', forward);
  next.addEventListener('click', forward);
  prev.addEventListener('click', () => { begin(cards[at]); show(at - 1, true); });
  // Watch the open attribute, not the toggle event: toggle fires a task later, so Next and the stored progress
  // would lag the click (a reload right after a reveal lost it). Answers opened from storage were sent before.
  new MutationObserver((changes) => {
    for (const { target } of changes) {
      const card = target.closest('[data-q]');
      if (!card || !target.open) continue;
      if (!revealed(progress(), card.dataset.set).includes(card.dataset.q)) {
        remember(card.dataset.set, card.dataset.q);
        begin(card);
        send('reveal', card);
        if (card === cards[last]) finish();
      }
      if (stepping && card === cards[at]) show(at);
    }
  }).observe(root, { subtree: true, attributeFilter: ['open'] });

  if (button) button.addEventListener('click', () => { begin(cards[at]); start(); });
  else start();
  return () => { if (stepping) stop(false); };
}

for (const root of document.querySelectorAll('[data-practice]')) stepper(root);

// The /questions tiles: "1 of 4 done" from this browser's progress.
const saved = progress();
for (const el of document.querySelectorAll('[data-done]')) {
  const ids = el.dataset.done.split(' ').filter(Boolean);
  const n = ids.filter((id) => { const [set, q] = id.split('/'); return revealed(saved, set).includes(q); }).length;
  if (n) { el.textContent = fill(W.practiceDone, { n, total: ids.length }); el.hidden = false; }
}

entitlement().then((e) => {
  if (!e.hasPass) return;
  for (const cta of document.querySelectorAll('a[data-pass-cta]')) {
    const set = cta.dataset.set || cta.closest('[data-question-set]')?.dataset.questionSet;
    if (!set) { cta.hidden = true; continue; } // a holder needs no "Get the pass" button
    cta.textContent = C.pass.buttons.openQuestions;
    cta.href = `/practice?set=${encodeURIComponent(set)}`;
  }
});
