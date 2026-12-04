// Build-time pages for the flagged features: the pass, sign-in, practice questions, the email list and the
// draft legal pages. flaggedPages() returns only the pages whose flag is on, so a build with a flag off has no
// such file and nothing to link to. Copy comes from shared/contract.json. Question sets arrive here as public
// views only (free questions, locked ones as counts): no locked text can be written from this file.
import { privacySections, PRIVACY_UPDATED } from './privacy-page.mjs';
import { esc, layout, logo, marked, senderLine, signupForm } from './site-pages.mjs';
import { fill, icon, smp, dateLong } from '../assets/render.js';
import { questionCounts, loadQuestionSets, setsForBuild, questionsIndex, loadGuide, guideOutline } from './questions.mjs';

const anyFlag = (flags) => Object.values(flags).some(Boolean);
const price = (c) => c.pass.priceDisplay;
// TODO(owner): the web refund policy is not decided. Until it is, the web shows this neutral line only: no window,
// no promise, no mention of Apple. Apple's wording (pass.refundText) is for the iPhone app.
const refundLine = (c) => fill(c.pass.webRefundText, { contactEmail: c.brand.contactEmail });
// "One pass, both places" copy waits for the iPhone build with web sign-in (auth.webAccountsOpen).
const placesLine = (c, cls) => (c.auth.webAccountsOpen ? bothPlaces(c, cls) : `<div class="afree ${cls}">${esc(c.pass.webOnlyLine)}</div>`);
const getPassButton = (c, from, cls = 'btn primary', set = '') => `<a class="${cls}" href="/pass?from=${from}" data-pass-cta${set ? ` data-set="${esc(set)}"` : ''}>${esc(fill(c.pass.buttons.getWeb, { price: price(c) }))}</a>`;
const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
// How a category reads in a count: "3 behavioural · 1 scenario · 1 prioritization".
const COUNT_WORDS = { behavioural: ['behavioural', 'behavioural'], clinical_scenario: ['scenario', 'scenarios'], prioritization: ['prioritization', 'prioritization'], motivation: ['motivation', 'motivation'] };
const lockedLine = (locked) => locked.map((r) => `${r.count} ${COUNT_WORDS[r.category][r.count === 1 ? 0 : 1]}`).join(' · ');
const lockedTotal = (set) => sum(set.locked, (r) => r.count);
const mergeLocked = (sets) => Object.keys(COUNT_WORDS).map((category) => ({ category, count: sum(sets, (s) => sum(s.locked.filter((r) => r.category === category), (r) => r.count)) })).filter((r) => r.count);

// ponytail: build-dist renders the home pass card and the posting cards without the build's counts or guide, so the
// pass copy reads the same published sets and guide file the build reads. Hand them in if build-dist ever does.
let numbers = null;
/** What the pass opens: { sets, total, free, locked, freeEach, parts }, from the published sets and the guide. */
const passNumbers = () => (numbers ??= { ...questionCounts(questionsIndex(setsForBuild(loadQuestionSets(), 'main')).sets), parts: guideOutline(loadGuide()).sections.length });
/** "The pass opens all 138 locked questions ... the 9-part interview guide." Hidden in pages the iPhone app opened. */
const opensAll = (c, cls = '') => { const n = passNumbers(); return `<p class="disc${cls}" data-pass-cta>${esc(fill(c.pass.opensAll, { locked: n.locked, n: n.parts }))}</p>`; };
/** The posting card's pass button: white, because Apply or the follow form is the yellow one. */
const unlockButton = (c, count, set = '') => `<a class="btn" href="/pass?from=posting_card" data-pass-cta${set ? ` data-set="${esc(set)}"` : ''}>${esc(fill(c.pass.buttons.unlockPosting, { count, price: price(c) }))}</a>`;

/**
 * The quiet pass card: what the pass opens, counted from the data, then what stays free (`lead`).
 * `from` names the place for analytics. The whole card is hidden in pages the iPhone app opened.
 */
export function passCard(c, lead, from, cls = '') {
  const B = c.pass.buttons;
  const n = passNumbers();
  return `<div class="w-card passcard passrow${cls}" data-zone="pass" data-pass-cta>
      <div>
        <div class="row gap8 mb10"><span class="badge pass">${esc(c.web.passBadges.pass)}</span><span class="badge">${esc(c.web.passBadges.optional)}</span></div>
        <h2>${esc(fill(c.pass.cardTitle, { locked: n.locked }))}</h2>
        <p data-price>${esc(fill(c.pass.cardCounts, { free: n.free, locked: n.locked, n: n.parts, price: price(c) }))} ${esc(lead)}</p>
      </div>
      <div class="center"><a class="btn fit" href="/pass?from=${from}">${esc(B.seeInside)}</a><a class="tlink" href="/sign-in">${esc(B.haveOne)}</a></div>
    </div>`;
}

// ---------------------------------------------------------------- practice-question parts
const tipsList = (q, c) => (q.tips?.length ? `<p class="from"><b>${esc(c.questions.tipsLead)}</b></p><ul class="w-list tips">${q.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '');
const freeRow = (q, set, c) => `<div class="fq"><span class="ty"><span>${esc(c.questions.categories[q.category].type)}</span>${smp(c, set.sample === true)}</span><p class="q">${esc(q.prompt)}</p>${tipsList(q, c)}<p class="from">${esc(c.questions.sourcedFromLead)} ${esc(q.from.note)}</p></div>`;
const lockedRows = (set, c) => set.locked.map((r) => { const cat = c.questions.categories[r.category]; return `<div><span class="lk">${icon('lock')}</span><span class="t">${esc(cat.locked)}<small>${esc(fill(c.questions.lockedMore, { count: r.count, unit: cat.unit[r.count === 1 ? 0 : 1] }))}</small></span><span class="badge pass">${esc(c.web.passBadges.pass)}</span></div>`; }).join('');
const sourcesLine = (sources, c, sample, cls = '', extra = '', short = '') => `<p class="disc${cls}"><b>${esc(c.questions.sourcedFromLead)}</b> ${short ? `<span class="d-only">` : ''}${sources.map((s) => `<a class="link" href="${esc(s.url)}" rel="noopener">${esc(s.label)}</a>`).join(', ')}.${short ? `</span><span class="m-only">${esc(short)}</span>` : ''} ${smp(c, sample, c.web.sampleLinks)}${extra}</p>`;
const howMade = (c, hospital, cls = '', id = '') => `<p class="disc${cls}"${id ? ` id="${id}"` : ''}><b>${esc(c.questions.howMadeLead)}</b> ${esc(fill(c.questions.howMade, { hospital }))}</p>`;
const uniqueSources = (sets) => [...new Map(sets.flatMap((s) => s.sources).map((s) => [s.label, s])).values()];
const generalOf = (questions) => questions.sets.filter((s) => s.scope === 'general');
/** Every general set as a row with its counts. Linked from every hospital page, posting card and the index. */
const generalList = (general, c) => `<div class="mlist plain">${general.map((s) => `<a class="mrow" href="/questions/${esc(s.id)}"><span class="t">${esc(s.title)}</span><span class="small muted">${esc(fill(c.web.setSummaryGeneral, { total: s.total, free: s.free.length, locked: lockedTotal(s) }))}</span></a>`).join('')}</div>`;

/** "Practice for this interview": the hospital's own sets (if any), every general set, and the pass button. */
function practiceCard(h, mine, { contract: c, questions, flags }, from) {
  const W = c.web;
  const general = generalOf(questions);
  const n = questionCounts(general);
  const own = mine.length ? (() => { const k = questionCounts(mine); return `<a class="btn mt14" href="/questions/${esc(h.id)}">${esc(fill(W.hospitalSetLine, { hospital: h.short_name, total: k.total, free: k.free }))}</a>`; })() : '';
  const list = general.length ? `<p class="disc mt14">${esc(fill(W.practiceFallbackBody, { sets: n.sets, free: n.free }))}</p>${generalList(general, c)}` : '';
  // "for this interview": the hospital's own locked questions, else the general sets'.
  const pass = flags.pass ? `${opensAll(c, ' mt14')}${unlockButton(c, questionCounts(mine.length ? mine : general).locked)}` : '';
  return `<div class="w-card passcard pcard" data-zone="practice" data-question-set="${esc(mine[0]?.id || '')}"><h3>${esc(W.practiceFallbackTitle)}</h3><p class="disc">${esc(c.questions.label)}</p>${own}${list}${pass}</div>`;
}

/** The practice-questions card on a posting page: the full card for desktop and the short one for a phone. */
export function postingQuestionsCard(p, h, ctx) {
  const { contract: c, questions, flags } = ctx;
  const Q = c.questions;
  const W = c.web;
  const set = questions.sets.find((s) => s.scope === 'posting' && s.postingId === p.id);
  if (!set) return practiceCard(h, questions.sets.filter((s) => s.hospitalId === h.id), ctx);
  const free = set.free.length;
  const locked = lockedTotal(set);
  const made = dateLong(set.generatedOn);
  const pass = flags.pass ? `${opensAll(c, ' mt10')}${unlockButton(c, locked, set.id)}` : '';
  return `<div class="w-card passcard qfull pcard" data-zone="practice" data-question-set="${esc(set.id)}">
          <div class="between mb10"><h3>${esc(W.nav.questions)}</h3><span class="badge">${esc(fill(W.freeOf, { free, total: set.total }))}</span></div>
          <div class="plabel">${esc(Q.label)}<small>${esc(fill(W.generatedOn, { date: made }))} ${esc(fill(W.setSummaryPosting, { total: set.total, free, locked }))}</small></div>
          ${sourcesLine(set.sources, c, set.sample === true, ' mt10')}
          <div class="lab"><span>${esc(fill(W.freeSampleOf, { free, total: set.total }))}</span></div>
          <div class="fqs">${set.free.map((q) => freeRow(q, set, c)).join('')}</div>
          <div class="lab"><span>${esc(fill(W.lockedLab, { count: locked }))}</span></div>
          <div class="set">${lockedRows(set, c)}</div>
          ${howMade(c, h.short_name, ' howmade')}
          ${generalOf(questions).length ? `<div class="lab"><span>${esc(W.generalSetsTitle)}</span></div>${generalList(generalOf(questions), c)}` : ''}
          ${pass}
          <p class="tiny muted center mt10">${esc(c.pass.keepLine)} ${esc(c.pass.cardTail)} <a class="link" href="/questions/${esc(h.id)}">${esc(fill(W.allQuestionsFor, { hospital: h.short_name }))}</a></p>
        </div>
        <div class="card passcard qmini pcard" data-zone="practice">
          <a class="qmini-top" href="/practice?set=${esc(set.id)}">
            <span class="between"><b class="rd qmini-title">${esc(Q.freeSample)} · ${free} of ${set.total}</b><span class="badge">${esc(Q.categories[set.free[0].category].type.toUpperCase())}</span></span>
            <span class="qmini-sub">${esc(Q.label)}<br>${esc(fill(W.sourcedPublic, { date: made }))}</span>
            <span class="qmini-q">${esc(set.free[0].prompt)}</span>
            <span class="link qmini-more">${esc(fill(W.seeAllFree, { free }))}</span>
          </a>
          <a class="row qmini-lock" href="/questions/${esc(h.id)}"><span class="lk">${icon('lock')}</span><span class="t"><b>${esc(fill(W.lockedHere, { count: locked }))}</b><br>${esc(lockedLine(set.locked))}</span><span class="badge pass">${esc(W.passBadges.pass)}</span></a>
          ${generalOf(questions).length ? `<a class="link qmini-more" href="/questions#general-sets">${esc(fill(W.generalSetsLink, { sets: generalOf(questions).length }))}</a>` : ''}
          ${pass}
        </div>`;
}

function hospitalQuestions(h, sets, ctx) {
  const { contract: c, flags, questions } = ctx;
  const Q = c.questions;
  const W = c.web;
  const title = fill(W.questionsFor, { hospital: h.short_name });
  const description = `${Q.label} What Extern Insider has generated for ${h.name}, the free sample, and where each question came from.`;
  const general = generalOf(questions);
  // Practice sets for every posting: on every hospital page, with their sources, so "the public sources above" is true.
  const generalBlock = general.length ? `<h2 class="grp-h">${esc(W.generalSetsTitle)}</h2>${generalList(general, c)}${sourcesLine(uniqueSources(general), c, false, ' mt10')}<p class="disc mt8"><b>${esc(Q.howMadeLead)}</b> ${esc(Q.howMadeGeneral)}</p>` : '';
  if (!sets.length) {
    // Robustness only: every hospital has a set today. Never an empty "not generated" state.
    return layout({ title, description, nav: 'questions', flags, scripts: ['questions.js'], body: `<div class="w-page">
    <p class="crumb"><a class="link" href="/hospitals">${esc(W.nav.hospitals)}</a> › ${esc(h.name)} › ${esc(W.nav.questions)}</p>
    <h1 class="w-h1">${esc(title)}</h1>
    ${practiceCard(h, [], ctx, 'hospital_questions')}
    ${generalBlock}
  </div>` });
  }
  const wides = sets.filter((s) => s.scope === 'hospital');
  const wide = wides[0] || sets[0];
  const total = sum(sets, (s) => s.total);
  const free = sum(sets, (s) => s.free.length);
  const locked = total - free;
  const made = dateLong(sets.map((s) => s.generatedOn).sort().pop());
  const read = dateLong(sets.flatMap((s) => s.sources.map((x) => x.fetched_on)).sort().pop());
  const setsText = `${sets.length} ${sets.length === 1 ? 'set' : 'sets'}`;
  const sample = sets.some((s) => s.sample === true);
  const lockBadge = `<span class="row"><span class="lk">${icon('lock')}</span><span class="badge pass">${esc(W.passBadges.pass)}</span></span>`;
  const isWide = (s) => s.scope === 'hospital' || s === wide;
  const setRow = (s) => `<tr><td class="role">${s.scope === 'posting' ? `<a class="link" href="/p/${esc(s.postingId)}">${esc(s.title)}</a>` : esc(s.title)}<br><span class="small muted fw4">${esc(isWide(s) ? W.setShownAbove : W.setOnPosting)}</span></td><td><b>${s.total}</b></td><td><b>${s.free.length}</b></td><td><b>${lockedTotal(s)}</b></td><td class="small">${esc(lockedLine(s.locked))}</td><td>${lockBadge}</td></tr>`;
  const listRow = (s) => `<a href="${s.scope === 'posting' ? `/p/${esc(s.postingId)}` : flags.pass ? '/pass?from=locked_row' : '#how-made'}"><span class="lk">${icon('lock')}</span><span class="t">${esc(isWide(s) ? W.setHospitalWide.charAt(0).toUpperCase() + W.setHospitalWide.slice(1) : fill(W.setPostingLabel, { unit: s.title.split(', ').pop() }))}: ${lockedTotal(s)} locked<small>${esc(lockedLine(s.locked))}</small></span><span class="badge pass">${esc(W.passBadges.pass)}</span></a>`;
  const passSide = flags.pass ? `<div class="w-card passcard hq-pass">
          <div class="row gap8 mb10"><span class="badge pass">${esc(W.passBadges.pass)}</span></div>
          <h3>${esc(fill(W.moreInPass, { count: locked, hospital: h.short_name }))}</h3>
          <p class="mb12" data-price>${esc(price(c))}. ${esc(c.pass.keepLine)} ${esc(c.pass.cardTail)} ${esc(W.alsoInPass)}</p>
          <ul class="w-list">${W.alsoInPassItems.map((t) => `<li>${icon('check', 's')}<span>${esc(t)}</span></li>`).join('')}</ul>
          <div class="afree afree-mid"><span class="badge">${esc(c.pass.alwaysFreeBadge)}</span><br>${esc(W.passAlwaysFree)}</div>
          ${getPassButton(c, 'hospital_questions')}
          <p class="tiny muted center mt12">${esc(c.auth.webAccountsOpen ? W.onePassBoth : c.pass.webOnlyLine)} <a class="link" href="/sign-in">${esc(c.pass.buttons.haveOne)}</a></p>
        </div>` : '';
  const body = `<div class="w-page hq fill" data-question-set="${esc(wide.id)}">
    <p class="crumb"><a class="link" href="/hospitals">${esc(W.nav.hospitals)}</a> › ${esc(h.name)} › ${esc(W.nav.questions)}</p>
    <div class="row gap12"><span class="mono">${esc(h.initials)}</span><h1><span class="d-only">${esc(title)}</span><span class="m-only">${esc(fill(W.questionsForMobile, { hospital: h.short_name }))}</span></h1>${smp(c, sample)}</div>
    <div class="plabel">${esc(Q.label)}<small><span class="d-only">${esc(fill(W.generatedOn, { date: made }))} ${esc(fill(W.pagesLastRead, { hospital: h.short_name, date: read }))} ${esc(fill(W.setsSummary, { total, sets: setsText, free, locked }))}</span><span class="m-only">${esc(fill(W.generatedOn, { date: made }).replace(/\.$/, ''))} · ${total} questions in ${setsText}</span></small></div>
    ${sourcesLine(uniqueSources(sets), c, sample, ' hq-sources', ` <a class="link m-only" href="#how-made">${esc(W.howMadeLink)}</a>`, fill(W.sourcesShortMobile, { hospital: h.short_name }))}
    <div class="w-grid">
      <div>
        ${(wides.length ? wides : [wide]).map((w) => `<div class="lab"><span class="d-only">${esc(fill(W.freeSampleHospital, { free: w.free.length, total: w.total }))}</span><span class="m-only">${esc(c.questions.freeSample)} · ${esc(W.setHospitalWide)} · ${w.free.length} of ${w.total}</span></div>
        <div class="fqs">${w.free.map((q) => freeRow(q, w, c)).join('')}</div>`).join('')}
        <div class="lab locked"><span>${esc(W.lockedLabShort)}</span></div>
        <div class="set hq-list">${sets.map(listRow).join('')}</div>
      </div>
      ${passSide}
    </div>
    <div class="lab all hq-sets"><span>${esc(fill(W.allSetsLab, { hospital: h.short_name }))}</span></div>
    <table class="w-table sets hq-sets"><colgroup><col class="c1"><col class="c2"><col class="c3"><col class="c4"><col class="c5"><col class="c6"></colgroup>
      <thead><tr>${[...W.setCols, ''].map((t) => `<th scope="col">${esc(t)}</th>`).join('')}</tr></thead>
      <tbody>${sets.map(setRow).join('')}${sets.length > 1 ? `<tr><td class="role">${esc(sets.length === 2 ? W.setBoth : W.setAll)}</td><td><b>${total}</b></td><td><b>${free}</b></td><td><b>${locked}</b></td><td class="small">${esc(lockedLine(mergeLocked(sets)))}</td><td></td></tr>` : ''}</tbody>
    </table>
    ${howMade(c, h.short_name, ' hq-how mt14', 'how-made')}
    ${generalBlock}
    <div class="grow hq-spacer"></div>
    ${flags.pass ? getPassButton(c, 'hospital_questions', 'btn primary hq-buy') : ''}
  </div>`;
  return layout({ title, description, nav: 'questions', body, scripts: ['questions.js'], flags });
}

/** A general set: practice for every posting, at /questions/<set id>. Free questions with tips, locked ones as counts. */
function generalSetPage(set, { contract: c, flags }) {
  const Q = c.questions;
  const W = c.web;
  const free = set.free.length;
  const locked = lockedTotal(set);
  const body = `<div class="w-page" data-question-set="${esc(set.id)}">
    <p class="crumb"><a class="link" href="/questions">${esc(W.nav.questions)}</a> › ${esc(set.title)}</p>
    <h1 class="w-h1">${esc(set.title)}</h1>
    <div class="plabel mt16">${esc(Q.label)}<small>${esc(fill(W.setSummaryGeneral, { total: set.total, free, locked }))}</small></div>
    ${sourcesLine(set.sources, c, set.sample === true, ' mt10')}
    <div class="lab"><span>${esc(fill(W.freeSampleOf, { free, total: set.total }))}</span></div>
    <div class="fqs">${set.free.map((q) => freeRow(q, set, c)).join('')}</div>
    ${locked ? `<div class="lab"><span>${esc(fill(W.lockedLab, { count: locked }))}</span></div><div class="set">${lockedRows(set, c)}</div>` : ''}
    ${flags.pass ? getPassButton(c, 'locked_row', 'btn primary mt14', set.id) : ''}
    <p class="disc mt14"><b>${esc(Q.howMadeLead)}</b> ${esc(Q.howMadeGeneral)} ${esc(Q.noAnswerKey)}</p>
  </div>`;
  return layout({ title: `${set.title}: ${W.nav.questions}`, description: `${Q.label} ${fill(W.setSummaryGeneral, { total: set.total, free, locked })}`, nav: 'questions', body, scripts: ['questions.js'], flags });
}

/** The guide's blocks as HTML: a paragraph or a list each. */
const guideBlocks = (blocks) => blocks.map((b) => (b.list ? `<ul class="w-list">${b.list.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : `<p class="mt8">${esc(b.text)}</p>`)).join('');

/**
 * /guide. Everyone sees the headings and the one free section, from guideOutline() (the build never hands this
 * page a locked section). A pass holder gets the whole guide from /api/guide, drawn by guide.js.
 */
function guidePage({ contract: c, flags, guide }) {
  const W = c.web;
  const free = guide.sections.find((s) => s.blocks);
  const body = `<div class="w-page" id="guide" data-zone="guide" data-state="loading">
    <h1 class="w-h1">${esc(W.guidePageTitle)}</h1>
    <p class="notice mt12" id="guide-msg" role="status">${esc(W.guideLoading)}</p>
    <p class="row gap12 mt12" id="guide-locked" hidden><a class="btn primary fit" href="/pass?from=guide_locked">${esc(fill(c.pass.buttons.seeWeb, { price: price(c) }))}</a><a class="btn fit" href="/sign-in?next=/guide">${esc(W.nav.signIn)}</a></p>
    <div id="guide-outline">
      <ol class="w-list guide-toc mt16">${guide.sections.map((s) => `<li><span>${esc(s.heading)}</span> <span class="badge${s.blocks ? ' new' : ''}">${esc(s.blocks ? W.guideFreeBadge : W.guideLockedPart)}</span></li>`).join('')}</ol>
      <h2 class="grp-h" id="guide-free">${esc(free.heading)}</h2>${guideBlocks(free.blocks)}
    </div>
    <div id="guide-body"></div>
  </div>`;
  return layout({ title: W.guidePageTitle, description: c.web.passFeatures[1].body, nav: 'pass', body, scripts: ['guide.js'], flags, noindex: true });
}

function questionsIndexPage({ contract: c, feed, questions, flags }) {
  const Q = c.questions;
  const W = c.web;
  const general = generalOf(questions);
  const g = questionCounts(general);
  const generalBlock = general.length ? `<h2 class="grp-h" id="general-sets">${esc(W.generalSetsTitle)}</h2>
    <p class="disc">${esc(fill(W.generalSetsBody, { sets: g.sets, total: g.total, free: g.free }))}</p>
    ${generalList(general, c)}
    ${sourcesLine(uniqueSources(general), c, false, ' mt10')}` : '';
  const withSets = feed.hospitals.map((h) => ({ h, sets: questions.sets.filter((s) => s.hospitalId === h.id) }));
  const k = questionCounts(questions.sets.filter((s) => s.hospitalId));
  const cards = withSets.map(({ h, sets }) => {
    if (!sets.length) return `<div class="w-card"><h3><a class="link" href="/questions/${esc(h.id)}">${esc(fill(W.questionsFor, { hospital: h.short_name }))}</a></h3><p>${esc(W.practiceFallbackTitle)}: ${esc(W.generalSetsTitle.toLowerCase())}.</p></div>`;
    const total = sum(sets, (s) => s.total); const free = sum(sets, (s) => s.free.length);
    return `<div class="w-card"><h3><a class="link" href="/questions/${esc(h.id)}">${esc(fill(W.questionsFor, { hospital: h.short_name }))}</a> ${smp(c, sets.some((s) => s.sample === true))}</h3><p>${esc(fill(W.generatedOn, { date: dateLong(sets.map((s) => s.generatedOn).sort().pop()) }))} ${esc(fill(W.setsSummary, { total, sets: `${sets.length} ${sets.length === 1 ? 'set' : 'sets'}`, free, locked: total - free }))}</p>${sourcesLine(uniqueSources(sets), c, sets.some((s) => s.sample === true), ' mt8')}</div>`;
  }).join('');
  const body = `<div class="w-page">
    <h1 class="w-h1">${esc(W.questionsIndexTitle)}</h1>
    <div class="plabel mt16">${esc(Q.label)}${questions.generated_on ? `<small>${esc(fill(W.generatedOn, { date: dateLong(questions.generated_on) }))}</small>` : ''}</div>
    ${generalBlock}
    ${flags.pass ? getPassButton(c, 'hospital_questions', 'btn primary fit mt14') : ''}
    <h2 class="grp-h">${esc(W.hospitalSetsTitle)}</h2>
    ${k.sets ? `<p class="disc">${esc(fill(W.hospitalSetsBody, { sets: k.sets, total: k.total, free: k.free }))}</p>` : ''}
    <div class="stack mt16">${cards}</div>
    <p class="disc mt14"><b>${esc(Q.howMadeLead)}</b> ${esc(Q.howMadeShort)}</p>
  </div>`;
  return layout({ title: W.questionsIndexTitle, description: `${Q.label} Practice sets for every posting and for each hospital, with the public sources each set was generated from.`, nav: 'questions', body, scripts: ['questions.js'], flags });
}

function practicePage({ contract: c, flags }) {
  const Q = c.questions;
  const W = c.web;
  const body = `<div class="w-page" id="practice" data-state="loading">
    <p class="crumb"><a class="link" href="/hospitals">${esc(W.nav.hospitals)}</a><span id="set-crumb"></span></p>
    <div class="row gap12"><h1 class="w-h1" id="set-title">${esc(fill(W.practiceSetTitle, { title: '' }).replace(/[:\s]+$/, ''))}</h1><span class="smp" id="set-sample" hidden>${esc(Q.sampleTag)}</span></div>
    <div class="plabel mt16">${esc(Q.label)}<small id="set-meta">${esc(W.practiceLoading)}</small></div>
    <p class="disc mt12"><b>${esc(Q.sourcedFromLead)}</b> <span id="set-sources">${esc(W.practiceSourcesFallback)}</span> <span class="smp" id="set-sample-links" hidden>${esc(W.sampleLinks)}</span></p>
    <div class="w-grid mt18">
      <div>
        <div class="chips mb8" id="set-chips" role="group" aria-label="${esc(W.nav.questions)}"></div>
        <div id="set-questions"></div>
        <div id="set-locked"></div>
      </div>
      <div>
        <div class="w-card">
          <button class="btn primary" type="button" id="practice-start" hidden>${esc(W.practiceStart)}</button>
          ${flags.pass ? `<a class="btn primary" id="practice-buy" href="/pass?from=locked_row" hidden>${esc(fill(c.pass.buttons.getWeb, { price: price(c) }))}</a>` : ''}
          <p class="small muted mt14" id="practice-note"></p>
          <p class="disc mt14 sepline wide-sep"><b>${esc(Q.howMadeLead)}</b> <span id="set-how">${esc(Q.howMadeShort)}</span> ${esc(Q.noAnswerKey)}</p>
        </div>
        <div class="w-card flat mt16" id="also" hidden><h3>${esc(W.alsoInYourPass)}</h3><ul class="w-list" id="also-list"></ul></div>
      </div>
    </div>
  </div>`;
  return layout({ title: `${W.nav.questions}: a practice set`, description: Q.label, nav: 'questions', body, scripts: ['practice.js'], flags, noindex: true });
}

// ---------------------------------------------------------------- the pass and sign-in
const feats = (c, active, n) => c.web.passFeatures.map((f) => `<div class="feat">${icon(f.icon)}<div><b>${esc(f.title)}</b><span>${esc(fill(active && f.activeBody ? f.activeBody : f.body, { sets: n.sets, free: n.freeEach }))}</span></div></div>`).join('');
const cantAndFree = (c, active) => `<div class="grid2 mt16">
            <div class="w-card flat"><h3>${esc(c.web.passCantTitle)}</h3><ul class="w-list">${(active ? c.web.passCantActive : c.web.passCant).map((t) => `<li>${icon('x', 's')}<span>${esc(t)}</span></li>`).join('')}</ul></div>
            <div class="w-card flat"><h3><span class="badge">${esc(c.pass.alwaysFreeBadge)}</span></h3><p>${esc(active ? c.web.passAlwaysFreeActive : c.web.passAlwaysFree)}</p></div>
          </div>`;
const bothPlaces = (c, cls) => `<div class="afree ${cls}"><b>${esc(c.pass.bothPlacesLead)}</b> ${esc(c.pass.bothPlaces)}</div>`;

/** "Look inside": exact counts, one free question with its tips (from a general set) and the guide's headings. */
function lookInside(c, questions, guide, n) {
  const W = c.web;
  const sample = generalOf(questions).flatMap((s) => s.free.map((q) => ({ q, s }))).find(({ q }) => q.tips?.length);
  return `<div class="w-card mt16 lookinside"><h3 class="mb10">${esc(W.lookInsideTitle)}</h3>
          <p>${esc(fill(W.lookInsideCounts, { sets: n.sets, total: n.total, n: guide.sections.length, free: n.free }))}</p>
          ${sample ? `<div class="lab"><span>${esc(W.lookInsideQuestion)}</span></div><div class="fqs">${freeRow(sample.q, sample.s, c)}</div><p class="disc">${esc(c.questions.label)}</p>` : ''}
          <div class="lab"><span>${esc(W.lookInsideGuide)}</span></div>
          <ol class="w-list guide-toc">${guide.sections.map((s) => `<li>${s.blocks ? `<a class="tlink" href="/guide#guide-free">${esc(s.heading)}</a> <span class="badge new">${esc(W.guideFreeBadge)}</span>` : esc(s.heading)}</li>`).join('')}</ol>
        </div>`;
}

function passPage({ contract: c, flags, questions, guide }) {
  const W = c.web;
  const n = questionCounts(questions.sets);
  const real = questions.sets.filter((s) => s.sample !== true); // the counts leave sample sets out, so this line does too
  const trust = questions.generated_on ? `<p class="tiny muted mt10">${esc(fill(W.passTrust, { date: dateLong(questions.generated_on) }))}</p>` : '';
  const body = `<div class="w-page" id="pass-page" data-zone="pass">
    <div class="row gap8 mb12"><span class="badge pass">${esc(W.passBadges.pass)}</span></div>
    <h1 class="w-h1">${marked(c.pass.outcomeTitle, 'ready.')}</h1>
    <p class="lede">${esc(fill(c.pass.ledeCounts, { free: n.free, locked: n.locked, sets: n.sets, n: guide.sections.length }))}</p>
    <p class="small muted pass-locked">${esc(fill(W.passLockedBy, { text: lockedLine(mergeLocked(real)) }))}</p>
    <p class="notice mb16" id="pass-msg" role="status" hidden></p>
    <div class="w-grid">
      <div>
        <div class="w-card"><h3 class="mb14">${esc(W.passWhatYouGet)}</h3>${feats(c, false, n)}</div>
        ${lookInside(c, questions, guide, n)}
        ${cantAndFree(c, false)}
      </div>
      <form class="w-card passcard" id="buy-form" data-zone="buy" data-price novalidate>
        <p class="small muted">${esc(c.pass.priceLabel)}</p>
        <div class="rd price-amt">${esc(price(c))}</div>
        <p class="mb16"><b>${esc(c.pass.keepLine)}</b> ${esc(W.passPriceLine)}</p>
        ${trust}
        <label class="field" for="pass-email">${esc(W.passEmailLabel)}</label>
        <input class="input lg" id="pass-email" name="email" type="email" autocomplete="email" required placeholder="${esc(c.email.placeholder)}">
        <button class="btn primary mt16" type="submit" id="buy">${esc(fill(c.pass.buttons.buyWeb, { price: price(c) }))}</button>
        <p class="small next-step mt12">${esc(W.passNextStep)}</p>
        <p class="tiny muted mt6">${esc(W.passStripeNote)}</p>
        <p class="tiny muted mt10 sepline"><span data-refund>${esc(refundLine(c))}</span> <a class="link" href="/terms">${esc(W.termsLink)}</a> · <a class="link" href="/privacy">${esc(W.privacyLink)}</a></p>
        ${placesLine(c, 'mt14')}
        <p class="center mt6"><a class="tlink" href="/sign-in">${esc(c.pass.buttons.haveOne)}</a></p>
      </form>
    </div>
  </div>`;
  return layout({ title: `${c.pass.name}: ${price(c)}, pay once`, description: fill(c.pass.webLede, { price: price(c) }), nav: 'pass', body, scripts: ['pass.js'], flags });
}

function passActivePage({ contract: c, flags, questions }) {
  const W = c.web;
  const n = questionCounts(questions.sets);
  // The roundup is its own choice, asked after paying (not on the sign-in step). The box starts empty.
  const roundup = flags.signup ? `<form class="mt14" id="roundup-form" novalidate>
          <label class="consent" for="roundup"><input class="chk" type="checkbox" id="roundup" name="roundup"><span>${esc(c.email.roundupCheckbox)} ${esc(c.email.roundupCheckboxSenderLead)} ${senderLine(c)}</span></label>
          <button class="btn mt10" type="submit">${esc(W.roundupSave)}</button>
          <p class="msg" id="roundup-msg" role="status" hidden></p>
        </form>` : '';
  const app = c.auth.webAccountsOpen ? `<h3 class="app-h">${esc(W.appTitle)}</h3>
        <ul class="w-list">${W.appSteps.map((t) => `<li>${icon('check', 's')}<span>${esc(t).replace('{email}', `<span data-email>${esc(W.yourEmail)}</span>`)}</span></li>`).join('')}</ul>` : '';
  const body = `<div class="w-page" id="pass-active" data-state="checking">
    <div class="row gap8 mb12" data-when="active" hidden><span class="badge pass">${esc(W.nav.passActive)}</span><span class="small muted" data-signed-in-as></span></div>
    <h1 class="w-h1"><span data-when="checking waiting">${esc(W.passActiveChecking)}</span><span data-when="active" hidden>${marked(c.pass.activeTitleWeb, 'Yours to keep.')}</span><span data-when="none" hidden>${esc(c.auth.noPassForEmail)}</span></h1>
    <p class="lede" data-when="active" hidden><span data-paid hidden>${esc(W.passActivePaid)} </span>${esc(W.passActiveLede)}<span data-paid hidden> ${esc(W.passActiveReceipt)}</span></p>
    <p class="lede" data-when="waiting" hidden>${esc(W.passActiveWaiting)}</p>
    <div data-when="none" hidden><p class="lede">${esc(W.passActiveNone)}</p><p class="row gap12"><a class="btn fit" href="/sign-in?next=/pass/active">${esc(W.nav.signIn)}</a><a class="btn fit" href="/pass">${esc(c.pass.buttons.see)}</a></p></div>
    <div class="w-grid" data-when="active" hidden>
      <div>
        <div class="w-card"><h3 class="mb14">${esc(W.passNowOpen)}</h3>${feats(c, true, n)}</div>
        ${cantAndFree(c, true)}
      </div>
      <div class="w-card passcard">
        <a class="btn primary" href="${flags.questions ? '/questions' : '/'}">${esc(c.pass.buttons.openQuestions)}</a>
        <p class="center mt6"><a class="tlink" href="/guide">${esc(W.guidePageTitle)}</a></p>
        ${app}
        ${placesLine(c, 'mt14')}
        ${roundup}
        <p class="tiny muted mt12 sepline"><span data-refund>${esc(refundLine(c))}</span> <a class="link" href="/terms">${esc(W.termsLink)}</a></p>
      </div>
    </div>
  </div>`;
  return layout({ title: `${c.pass.name}: your pass`, description: c.pass.activeTitleWeb, nav: 'pass', body, scripts: ['pass.js'], flags, noindex: true });
}

function signInPage({ contract: c, flags }) {
  const W = c.web;
  const A = c.auth;
  const body = `<div class="w-page">
    <div class="w-grid mid" id="signin" data-state="email">
      <div class="w-card signin-card">
        <h1 class="w-h1"><span data-title="default">${esc(A.signInTitleWeb)}</span><span data-title="pay" hidden>${esc(W.signInTitlePay)}</span></h1>
        <p class="muted mb18"><span data-title="default">${esc(A.signInBodyWeb)}</span><span data-title="pay" hidden>${esc(W.signInBodyPay)}</span></p>
        <form id="email-form" data-when="email" novalidate>
          <label class="field" for="signin-email">${esc(W.signInEmailLabel)}</label>
          <input class="input lg" id="signin-email" name="email" type="email" autocomplete="email" required placeholder="${esc(c.email.placeholder)}">
          <button class="btn primary" type="submit">${esc(W.signInSendCode)}</button>
        </form>
        <form id="code-form" data-when="code nopass" novalidate hidden>
          <label class="field" for="signin-email-shown">${esc(W.signInEmailLabel)}</label>
          <div class="between gap10"><input class="input lg" id="signin-email-shown" type="email" readonly><button type="button" class="link" id="change-email">${esc(W.signInChange)}</button></div>
          <div class="between"><label class="field" for="signin-code">${esc(W.signInCodeSent)}</label></div>
          <div class="code">${'<span></span>'.repeat(A.codeLength)}<input id="signin-code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="${A.codeLength}" pattern="[0-9]*" required></div>
          <button class="btn primary" type="submit">${esc(W.nav.signIn)}</button>
          <p class="center mt4"><button type="button" class="tlink" id="resend">${esc(W.signInResend)}</button></p>
        </form>
        <p class="msg" id="signin-msg" role="alert" hidden></p>
        <div class="box nopass" data-when="nopass" hidden><b class="rd">${esc(A.noPassForEmail)}</b><br>${esc(A.webAccountsOpen ? W.noPassBodyLinked : W.noPassBody)} <a class="link" href="/pass">${esc(c.pass.buttons.see)}</a></div>
      </div>
      <div>
        ${A.webAccountsOpen ? `<div class="w-card flat"><h3>${esc(W.appBuyerTitle)}</h3><p>${esc(W.appBuyerBody)}</p></div>` : ''}
        ${placesLine(c, 'mt16')}
        <p class="small muted mt16">${esc(W.noPassYet)} <a class="link" href="/pass">${esc(c.pass.buttons.see)}</a>. ${esc(A.signInOnlyEmail)}</p>
      </div>
    </div>
  </div>`;
  return layout({ title: A.signInTitleWeb, description: A.signInBodyWeb, nav: 'signIn', body, scripts: ['signin.js'], flags, noindex: true });
}

// ---------------------------------------------------------------- the email list
const sentBy = (c) => `${esc(c.web.sentBy)} ${senderLine(c)}. ${esc(c.web.notSentByHospital)} <a class="link" href="/email">${esc(c.email.consentPageTitle)}</a>`;
const whatYoullGet = (W) => `<ul class="w-list">${W.whatYoullGet.map((t) => `<li>${icon('check', 's')}<span>${esc(t)}</span></li>`).join('')}</ul>`;

function emailPage({ contract: c, flags }) {
  const E = c.email;
  const text = (t) => esc(fill(t, { postal: c.address.postal, contactEmail: c.brand.contactEmail }));
  const [last, ...firstFour] = [...E.consentPageCards].reverse();
  // The signup form comes first, so the "Email alerts" link lands on it. What you get, then the explainer.
  const body = `<div class="w-page" data-zone="email">
    <h1 class="w-h1">${esc(E.cardTitle)}</h1>
    ${signupForm(c, 'web-email')}
    <h2 class="grp-h mt20">${esc(c.web.whatYoullGetTitle)}</h2>
    ${whatYoullGet(c.web)}
    <h2 class="grp-h mt20">${esc(E.consentPageTitle)}</h2>
    <p class="lede tight">${esc(E.consentPageIntro)}</p>
    <div class="grid2 g20">${firstFour.reverse().map((card) => `<div class="w-card"><h3>${esc(card.title)}</h3><p>${text(card.body)}</p></div>`).join('')}</div>
    <div class="w-card passrow mt20">
      <div>
        <h3>${esc(last.title)}</h3>
        <p>${text(last.body)}</p>
      </div>
      <a class="btn fit" href="/email/unsubscribe">${esc(E.unsubscribeButton)}</a>
    </div>
  </div>`;
  return layout({ title: `${E.consentPageTitle}: Extern Insider emails`, description: E.consentPageIntro, nav: 'email', body, flags });
}

function emailSentPage({ contract: c, flags }) {
  const E = c.email;
  const W = c.web;
  const body = `<div class="w-page sent fill" data-zone="email">
    <div class="hero-c">
      ${logo(88)}
      <h1>${marked(E.sentTitleWeb, 'your inbox.')}</h1>
      <p class="muted">${esc(c.web.emailSentBody).replace('{email}', `<b class="navy" data-email>${esc(W.yourAddress)}</b>`)}</p>
    </div>
    <div class="box">
      <div class="lab">${esc(W.signedUpForTitle)}</div>
      <ul class="ticks">${E.signedUpFor.map((t) => `<li>${icon('check')}<span>${esc(t)}</span></li>`).join('')}</ul>
    </div>
    <div class="grow hq-spacer"></div>
    <a class="btn primary mt20" href="/">${esc(W.backToPostings)}</a>
    <p class="center mt4"><a class="tlink" href="/#signup">${esc(W.differentAddress)}</a></p>
    <p class="tiny muted center">${senderLine(c)} · <a class="link" href="/email">${esc(E.consentPageTitle)}</a></p>
  </div>`;
  return layout({ title: E.sentTitleWeb, description: E.consentText, nav: 'email', body, scripts: ['email.js'], flags, noindex: true });
}

function emailConfirmedPage({ contract: c, flags }) {
  const E = c.email;
  const W = c.web;
  const body = `<div class="w-page" id="confirm" data-zone="email" data-state="pending">
    <div class="w-grid mid">
      <div>
        ${logo(96, 'logo confirm-logo')}
        <h1 class="w-h1 confirm-h1"><span data-when="pending">${esc(W.confirming)}</span><span data-when="ok" hidden>${marked(E.confirmedTitle, "That's it.")}</span><span data-when="failed" hidden>${esc(W.confirmFailed)}</span></h1>
        <p class="confirm-p" data-when="ok" hidden>${esc(E.confirmedBody).replace('{email}', `<b class="navy" data-email>${esc(W.yourAddress)}</b>`)}</p>
        <p class="confirm-p" data-when="failed" hidden>${esc(W.confirmFailedBody)}</p>
        <a class="btn primary inline" href="/">${esc(W.seeOpenPostings)}</a>
      </div>
      <div class="w-card">
        <h3>${esc(W.whatYoullGetTitle)}</h3>
        ${whatYoullGet(W)}
        <p class="small muted mt12">${sentBy(c)}</p>
      </div>
    </div>
    ${flags.pass ? passCard(c, c.pass.cardLeadConfirmed, 'email_confirmed', ' after-grid') : ''}
  </div>`;
  return layout({ title: E.confirmedTitle, description: E.consentText, nav: 'email', body, scripts: ['email.js'], flags, noindex: true });
}

function unsubscribePage({ contract: c, flags }) {
  const W = c.web;
  const body = `<div class="w-page prose" id="unsubscribe" data-state="ready">
    <h1 class="w-h1">${esc(W.unsubscribeTitle)}</h1>
    <p class="lede tight">${esc(W.unsubscribeBody)}</p>
    <p data-when="ready"><button class="btn primary fit" type="button" id="unsubscribe-go">${esc(W.unsubscribeAction)}</button></p>
    <p class="notice" data-when="notoken" hidden>${esc(W.unsubscribeNoToken)}</p>
    <p class="notice" data-when="done" role="status" hidden>${esc(W.unsubscribeDone)}</p>
    <p class="notice" data-when="failed" role="alert" hidden>${esc(fill(W.unsubscribeFailed, { contactEmail: c.brand.contactEmail }))}</p>
    <p class="small muted mt16">${sentBy(c)}</p>
  </div>`;
  return layout({ title: W.unsubscribeTitle, description: W.unsubscribeBody, nav: 'email', body, scripts: ['email.js'], flags, noindex: true });
}

// ---------------------------------------------------------------- draft legal pages (owner and a lawyer must review)
function legalPage(kind, { contract: c, flags }) {
  const who = `${c.brand.sender}, ${c.address.postal}. Contact: ${c.brand.contactEmail}.`;
  if (kind === 'privacy') {
    const body = `<div class="w-page prose">
    <h1 class="w-h1">${esc(c.web.privacyTitle)}</h1>
    <p class="muted">Last updated ${esc(PRIVACY_UPDATED)}</p>
    ${privacySections({ contract: c, flags }).map(([h, ps]) => `<h2>${esc(h)}</h2>\n    ${ps.map((p) => `<p>${esc(p)}</p>`).join('\n    ')}`).join('\n    ')}
  </div>`;
    return layout({ title: `${c.web.privacyTitle}: Extern Insider`, description: `${c.web.privacyTitle} for Extern Insider, the independent tracker of Ontario nursing extern postings.`, body, flags });
  }
  const sections = [
    ['What this site is', 'Extern Insider lists public nursing extern postings from Ontario hospitals and links to each hospital\'s own posting. It is not a job board and it never takes an application. It is not affiliated with any hospital.'],
    ['Check the hospital\'s page', 'We check each posting and show when we last looked, but a hospital can change or close a posting at any time. The hospital\'s page is the final word.'],
    ['Practice questions', `${c.questions.label} They are generated by Extern Insider from public sources. No hospital wrote, saw or approved them, and there is no answer key.`],
    [c.pass.name, `The pass is one payment of ${c.pass.priceDisplay}. It has no end date and nothing renews. ${c.auth.webAccountsOpen ? c.pass.bothPlaces : c.pass.webOnlyLine} It does not change your odds with any hospital.`],
    ['Refunds', refundLine(c)],
    ['Contact', who],
  ];
  const title = c.web.termsTitle;
  const body = `<div class="w-page prose">
    ${c.legal.draft === false ? '' : `<p class="draft" role="note">${esc(c.legal.draftBanner)}</p>\n    `}<h1 class="w-h1">${esc(title)}</h1>
    ${sections.map(([h, p]) => `<h2>${esc(h)}</h2><p${p.includes(c.pass.priceDisplay) ? ' data-price' : ''}>${esc(p)}</p>`).join('\n    ')}
  </div>`;
  return layout({ title: `${title}: Extern Insider`, description: `${title} for Extern Insider, the independent tracker of Ontario nursing extern postings.`, body, flags });
}

/** The privacy page is on every build: the app and the App Store listing link to it. */
export function publicLegalPages(ctx) {
  const c = { ...ctx, flags: ctx.build.flags };
  return [{ file: 'privacy.html', path: '/privacy', html: legalPage('privacy', c), noindex: false }];
}

/**
 * Every page behind a flag, for this build's flags (architecture 10.1). Each item is { file, path, html, noindex }.
 * ctx is the build's pageContext: { build, contract, feed, questions, site, today }.
 */
export function flaggedPages(ctx) {
  const flags = ctx.build.flags;
  const c = { ...ctx, flags };
  const pages = [];
  const add = (path, html, noindex = false) => pages.push({ file: `${path.slice(1)}.html`, path, html, noindex });
  if (flags.signup) {
    add('/email', emailPage(c));
    add('/email/sent', emailSentPage(c), true);
    add('/email/confirmed', emailConfirmedPage(c), true);
    add('/email/unsubscribe', unsubscribePage(c), true);
  }
  if (flags.questions) {
    add('/questions', questionsIndexPage(c));
    for (const h of ctx.feed.hospitals) add(`/questions/${h.id}`, hospitalQuestions(h, ctx.questions.sets.filter((s) => s.hospitalId === h.id), c));
    for (const set of ctx.questions.sets.filter((s) => s.scope === 'general')) add(`/questions/${set.id}`, generalSetPage(set, c));
    add('/practice', practicePage(c), true);
  }
  if (flags.pass) {
    add('/pass', passPage(c));
    add('/pass/active', passActivePage(c), true);
    add('/sign-in', signInPage(c), true);
    add('/guide', guidePage(c), true);
  }
  if (anyFlag(flags)) {
    add('/terms', legalPage('terms', c));
  }
  return pages;
}
