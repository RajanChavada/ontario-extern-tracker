// /practice?set=<id>. Asks the server for the set. Every question is drawn only when the reply says
// access: 'full'. Otherwise the free questions are drawn in full and the locked ones as a count per category.
// No locked text is in this page or in any file of the site: it exists only in a 'full' reply.
// The questions run through the same stepper as the set pages (questions.js), started by "Start practice".
import { C, api } from './site.js';
import { esc, fill, icon, dateLong, checkedLong } from './render.js';
import { ontarioToday } from './logic.js';
import { stepper } from './questions.js';

const Q = C.questions;
const W = C.web;
const $ = (id) => document.getElementById(id);
const id = new URLSearchParams(location.search).get('set') || '';

async function load() {
  const r = await api(`/api/questions?set=${encodeURIComponent(id)}`);
  const set = r.ok && Array.isArray(r.data.sets) ? r.data.sets.find((s) => s.id === id) : null;
  if (set) return { set, full: r.data.access === 'full' && Array.isArray(set.questions) };
  // No answer from the server: the public index still has the free sample.
  const index = await fetch('/questions/v1/index.json').then((res) => (res.ok ? res.json() : null)).catch(() => null);
  return { set: index?.sets?.find((s) => s.id === id) || null, full: false };
}

// The same card as freeRow() in scripts/pass-pages.mjs.
const card = (q, set) => `<article class="fq" data-cat="${esc(q.category)}" data-set="${esc(set.id)}" data-q="${esc(q.id)}">
  <span class="ty"><span>${esc(Q.categories[q.category].type)}</span>${set.sample === true ? `<span class="smp">${esc(Q.sampleTag)}</span>` : ''}</span>
  <h2 class="q" tabindex="-1">${esc(q.prompt)}</h2>
  <p class="try"><b>${esc(W.practiceExercise)}</b> ${esc(Q.formats[q.format].exercise)}</p>
  ${q.tips?.length ? `<details class="reveal"><summary>${esc(Q.revealTips)}</summary><p class="tips-h">${esc(Q.tipsLead)}</p><ul class="w-list tips">${q.tips.map((t) => `<li>${icon('check', 's')}<span>${esc(t)}</span></li>`).join('')}</ul>` : ''}
  <p class="from">${esc(Q.sourcedFromLead)} ${esc(q.from.note)}</p>${q.tips?.length ? '</details>' : ''}
</article>`;

const feedOf = () => fetch('/feed/v1/postings.json').then((res) => (res.ok ? res.json() : null)).catch(() => null);

load().then(async ({ set, full }) => {
  if (!set) { $('set-meta').textContent = W.practiceMissing; return; }
  const feed = await feedOf();
  const hospital = feed?.hospitals?.find((h) => h.id === set.hospitalId);
  const posting = set.postingId ? feed?.postings?.find((p) => p.id === set.postingId) : null;
  const checked = posting ? checkedLong(posting.last_checked, ontarioToday()) : '';
  const list = full ? set.questions : set.free;
  const total = full ? list.length : set.total;
  const general = set.scope === 'general';
  // a general set belongs to no hospital: its crumb and links go to the practice questions page
  const home = general ? ['/questions', W.generalSetsTitle] : [`/questions/${set.hospitalId}`, fill(W.allQuestionsFor, { hospital: set.title.split(',')[0] })];
  $('set-title').textContent = fill(W.practiceSetTitle, { title: set.title });
  document.title = `${fill(W.practiceSetTitle, { title: set.title })} · ${C.brand.name}`;
  $('set-crumb').innerHTML = general
    ? ` › <a class="link" href="/questions">${esc(W.nav.questions)}</a> › ${esc(set.title)}`
    : ` › ${esc(hospital ? hospital.name : set.hospitalId)} › <a class="link" href="/questions/${esc(set.hospitalId)}">${esc(W.nav.questions)}</a> › ${esc(set.title)}`;
  $('set-sample').hidden = $('set-sample-links').hidden = set.sample !== true;
  $('set-meta').textContent = `${fill(W.generatedOn, { date: dateLong(set.generatedOn) })}${checked ? ` ${fill(W.postingLastChecked, { when: checked })}` : ''}`;
  $('set-about').textContent = `${W.aboutQuestions} · ${fill(W.aboutSources, { n: set.sources.length })}`;
  $('set-sources').innerHTML = set.sources.map((s) => `<li><a class="link" href="${esc(s.url)}" rel="noopener">${esc(s.label)}</a></li>`).join('');
  $('set-how').textContent = general ? Q.howMadeGeneral : fill(Q.howMade, { hospital: set.title.split(',')[0] });
  $('set-questions').innerHTML = list.map((q) => card(q, set)).join('');
  $('set-questions').hidden = false;
  $('practice-note').textContent = fill(W.practiceStartNote, { total: list.length });
  const flow = $('set-flow');
  flow.toggleAttribute('data-free', !full);
  flow.dataset.locked = total - list.length;
  const start = $('practice-start');
  start.hidden = false;

  if (!full) {
    $('set-locked').innerHTML = `<div class="lab"><span>${esc(fill(W.lockedLab, { count: total - list.length }))}</span></div><div class="set">${(set.locked || []).map((row) => {
      const cat = Q.categories[row.category];
      return `<div><span class="lk">${icon('lock')}</span><span class="t">${esc(cat.locked)}<small>${esc(fill(Q.lockedMore, { count: row.count, unit: cat.unit[row.count === 1 ? 0 : 1] }))}</small></span><span class="badge pass">${esc(W.passBadges.pass)}</span></div>`;
    }).join('')}</div>`;
    const buy = $('practice-buy');
    if (buy) buy.hidden = false;
    stepper(flow, { button: start });
    return;
  }

  // A pass holder can show one category at a time. A chip leaves the one-at-a-time flow; starting practice goes back
  // to all of them.
  const cards = [...$('set-questions').children];
  let leave = () => {};
  const count = (category) => list.filter((q) => q.category === category).length;
  const chips = [['all', 'All', total], ...Object.keys(Q.categories).map((k) => [k, Q.categories[k].chip, count(k)]).filter(([, , n]) => n)];
  $('set-chips').innerHTML = chips.map(([key, label, n], i) => `<button type="button" class="chip${i ? '' : ' on'}" data-cat="${key}" aria-pressed="${!i}">${esc(label)} ${n}</button>`).join('');
  const pick = (chip) => {
    leave();
    for (const other of $('set-chips').children) { other.classList.toggle('on', other === chip); other.setAttribute('aria-pressed', String(other === chip)); }
    for (const el of cards) el.hidden = chip.dataset.cat !== 'all' && el.dataset.cat !== chip.dataset.cat;
  };
  $('set-chips').addEventListener('click', (event) => { const chip = event.target.closest('.chip'); if (chip) pick(chip); });
  start.addEventListener('click', () => pick($('set-chips').firstElementChild)); // before the stepper's own listener
  leave = stepper(flow, { button: start }) || leave;
  $('also-list').innerHTML = [`<a class="link" href="${esc(home[0])}">${esc(home[1])}</a>`, `<a class="link" href="/guide">${esc(W.guidePageTitle)}</a>`, ...W.alsoInPassItems.slice(1).map(esc)].map((t) => `<li>${icon('check', 's')}<span>${t}</span></li>`).join('');
  $('also').hidden = false;
});
