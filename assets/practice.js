// /practice?set=<id>. Asks the server for the set. Every question is drawn only when the reply says
// access: 'full'. Otherwise the free questions are drawn in full and the locked ones as a count per category.
// No locked text is in this page or in any file of the site: it exists only in a 'full' reply.
import { C, api } from './site.js';
import { esc, fill, icon, dateLong, checkedLong } from './render.js';
import { ontarioToday } from './logic.js';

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

const card = (q, set, corner) => `<div class="card qcard" data-cat="${esc(q.category)}">
  <div class="between"><span class="badge">${esc(Q.categories[q.category].type.toUpperCase())}</span><span class="row"><span class="tiny muted">${esc(corner)}</span>${set.sample === true ? `<span class="smp">${esc(Q.sampleTag)}</span>` : ''}</span></div>
  <p class="q">${esc(q.prompt)}</p>
  <p class="ex"><b>${esc(W.practiceExercise)}</b> ${esc(Q.formats[q.format].exercise)}</p>
  ${q.tips?.length ? `<p class="ex"><b>${esc(Q.tipsLead)}</b></p><ul class="w-list tips">${q.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
  <p class="from">${esc(Q.sourcedFromLead)} ${esc(q.from.note)}</p>
</div>`;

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
  const summary = full ? fill(W.setSummaryOpen, { total }) : fill(general ? W.setSummaryGeneral : W.setSummaryPosting, { total, free: list.length, locked: total - list.length });
  $('set-meta').textContent = general ? summary : `${fill(W.generatedOn, { date: dateLong(set.generatedOn) })}${checked ? ` ${fill(W.postingLastChecked, { when: checked })}` : ''} ${summary}`;
  $('set-sources').innerHTML = `${set.sources.map((s) => `<a class="link" href="${esc(s.url)}" rel="noopener">${esc(s.label)}</a>`).join(', ')}.`;
  $('set-questions').innerHTML = list.map((q, i) => card(q, set, full ? fill(W.practiceOf, { n: i + 1, total }) : Q.freeSample)).join('');
  const cards = [...$('set-questions').children];

  if (!full) {
    const locked = set.locked || [];
    $('set-locked').innerHTML = `<div class="lab"><span>${esc(fill(W.lockedLab, { count: total - list.length }))}</span></div><div class="set">${locked.map((row) => {
      const cat = Q.categories[row.category];
      return `<div><span class="lk">${icon('lock')}</span><span class="t">${esc(cat.locked)}<small>${esc(fill(Q.lockedMore, { count: row.count, unit: cat.unit[row.count === 1 ? 0 : 1] }))}</small></span><span class="badge pass">${esc(W.passBadges.pass)}</span></div>`;
    }).join('')}</div>`;
    const buy = $('practice-buy');
    if (buy) buy.hidden = false;
    $('practice-note').textContent = `${C.pass.keepLine} ${C.pass.cardTail}`;
    return;
  }

  const count = (category) => list.filter((q) => q.category === category).length;
  const chips = [['all', 'All', total], ...Object.keys(Q.categories).map((k) => [k, Q.categories[k].chip, count(k)]).filter(([, , n]) => n)];
  $('set-chips').innerHTML = chips.map(([key, label, n], i) => `<button type="button" class="chip${i ? '' : ' on'}" data-cat="${key}" aria-pressed="${!i}">${esc(label)} ${n}</button>`).join('');
  $('set-chips').addEventListener('click', (event) => {
    const chip = event.target.closest('.chip');
    if (!chip) return;
    for (const other of $('set-chips').children) { other.classList.toggle('on', other === chip); other.setAttribute('aria-pressed', String(other === chip)); }
    for (const el of cards) el.hidden = chip.dataset.cat !== 'all' && el.dataset.cat !== chip.dataset.cat;
  });

  // "Start practice": one question at a time, in set order. After the last one the whole list comes back.
  const start = $('practice-start');
  let at = -1;
  start.hidden = false;
  start.addEventListener('click', () => {
    at = at + 1 < cards.length ? at + 1 : -1;
    cards.forEach((el, i) => { el.hidden = at !== -1 && i !== at; });
    start.textContent = at === -1 ? W.practiceStart : at + 1 < cards.length ? W.practiceNext : W.practiceBack;
  });
  $('practice-note').textContent = fill(W.practiceStartNote, { total });
  $('set-how').textContent = general ? Q.howMadeGeneral : fill(Q.howMade, { hospital: set.title.split(',')[0] });
  $('also-list').innerHTML = [`<a class="link" href="${esc(home[0])}">${esc(home[1])}</a>`, `<a class="link" href="/guide">${esc(W.guidePageTitle)}</a>`, ...W.alsoInPassItems.slice(1).map(esc)].map((t) => `<li>${icon('check', 's')}<span>${t}</span></li>`).join('');
  $('also').hidden = false;
});
