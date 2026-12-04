// HTML for the postings lists and the posting page. No DOM and no network: every function returns a string.
// The site build calls these to write the static pages, and home.js and posting.js call the same functions with
// the reader's date, so the markup a script draws is the markup the build wrote.
// The exception is the last section: browser helpers home.js and posting.js share, which only run when called.
// `c` is shared/contract.json (the build) or the copy of it in /assets/contract.js (the browser).
import { displayState, daysBetween, isIsoDate, ontarioToday } from './logic.js';

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** "{count} hospitals" with { count: 16 }. Unknown names are left as they are. */
export const fill = (text, values = {}) => String(text).replace(/\{(\w+)\}/g, (m, k) => (k in values ? values[k] : m));

const ICONS = {
  ext: 'M8 16l8-8M9 8h7v7', check: 'M5 12.5l4.5 4.5L19 7.5', lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6', list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01', x: 'M6 6l12 12M18 6L6 18',
  doc: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6', chat: 'M4 5h16v11H10l-5 4v-4H4z',
};
export const icon = (name, cls = '') => `<svg class="i${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
// The live feed omits `sample`; only a literal true may draw the tag (a default of true marked every real row).
export const smp = (c, on, text = c.questions.sampleTag) => (on === true ? `<span class="smp">${esc(text)}</span>` : '');

// ---------------------------------------------------------------- dates. A time is printed only when the feed has one.
const utc = (iso, options) => { const [y, m, d] = iso.split('-').map(Number); return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(new Date(Date.UTC(y, m - 1, d))); };
export const monthDay = (iso) => utc(iso, { month: 'short', day: 'numeric' });                       // Dec 4
export const dayShort = (iso) => utc(iso, { weekday: 'short', month: 'short', day: 'numeric' });     // Fri, Dec 4
export const dateLong = (iso) => utc(iso, { month: 'short', day: 'numeric', year: 'numeric' });      // Dec 4, 2026
export const dayLong = (iso) => utc(iso, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); // Fri, Dec 4, 2026
const plusDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const ampm = (text) => text.replace(/\s?AM$/, ' a.m.').replace(/\s?PM$/, ' p.m.');
/** "23:59" -> "11:59 p.m. ET" */
export const clock = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return `${ampm(`${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`)} ET`; };
/** A feed stamp (a date, or a datetime with a zone) as its Ontario day and, when it has one, its time. */
export function stampParts(stamp) {
  if (isIsoDate(stamp)) return { day: stamp, time: '' };
  const t = new Date(stamp);
  if (typeof stamp !== 'string' || Number.isNaN(t.getTime())) return { day: null, time: '' };
  return { day: ontarioToday(t), time: ampm(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Toronto', hour: 'numeric', minute: '2-digit' }).format(t)) };
}
/** Table cell: "Today 7:42 a.m.", "Today", "Nov 28". */
export function checkedShort(stamp, today) {
  const { day, time } = stampParts(stamp);
  if (!day) return '';
  return day === today ? `Today${time ? ' ' + time : ''}` : monthDay(day);
}
/** In a sentence: "today at 7:42 a.m. ET", "today", "Nov 28, 2026". */
export function checkedLong(stamp, today) {
  const { day, time } = stampParts(stamp);
  if (!day) return '';
  return day === today ? `today${time ? ` at ${time} ET` : ''}` : dateLong(day);
}

// ---------------------------------------------------------------- one view of the feed for a given day
/** Every posting with what to show for it on `today`: its group, its display state and whether it is new. */
export function viewRows(feed, today) {
  const hospitals = new Map(feed.hospitals.map((h) => [h.id, h]));
  const rows = feed.postings.map((p) => {
    const h = hospitals.get(p.hospital_id);
    const st = displayState(p, h, today, feed.stale_after_days);
    const group = st.status === 'open' ? (p.type === 'talent_pool' ? 'pools' : 'open') : st.status === 'closed' ? 'closed' : 'unconfirmed';
    const seen = isIsoDate(p.first_seen) ? daysBetween(p.first_seen, today) : null;
    const isNew = st.status === 'open' && seen !== null && seen >= 0 && seen <= 7;
    return { p, h, st, group, isNew, soon: st.daysLeft !== null && st.daysLeft <= 7 };
  });
  const by = (group) => rows.filter((r) => r.group === group);
  const open = by('open').sort((a, b) => (a.p.closes_on || '9999').localeCompare(b.p.closes_on || '9999'));
  return { rows, open, pools: by('pools'), closed: by('closed'), unconfirmed: by('unconfirmed') };
}

const leftBadge = (n, c) => (n === 1 ? c.feed.labels.dayLeft : fill(c.feed.labels.daysLeft, { n }));
const applyText = (p, c) => fill(p.type === 'talent_pool' ? c.feed.labels.joinPoolWeb : c.feed.labels.applyOn, { host: p.apply_host || c.feed.labels.applyOnFallbackHost });
const added = (p, c) => fill(c.feed.labels.added, { date: monthDay(p.first_seen).toUpperCase() });
const tags = (r) => [r.group, r.isNew && r.group === 'open' ? 'new' : '', r.soon ? 'soon' : ''].filter(Boolean).join(' ');
/** No closing date: a talent pool keeps its own words; any other posting says the date was not posted. */
const noDate = (p, c, poolText) => (p.type === 'talent_pool' ? poolText : c.feed.labels.closingNotPosted);
// A link to the hospital's site opens a new tab. data-out and data-hospital feed posting_click (home.js, posting.js):
// type = posting | pool | unconfirmed. A closed posting's hospital page is not counted.
const out = (p, h, status) => `target="_blank" rel="noopener"${status === 'closed' ? '' : ` data-out="${status === 'unconfirmed' ? 'unconfirmed' : p.type === 'talent_pool' ? 'pool' : 'posting'}" data-hospital="${esc(h.id)}"`}`;
// An Apply link also carries what the apply panel says after the click: "Opened {host}" and "Practice for {hospital}".
const applyData = (p, h, c) => `data-apply data-host="${esc(p.apply_host || c.feed.labels.applyOnFallbackHost)}" data-hname="${esc(h.short_name)}"`;
const isLive = (r) => r.group === 'open' || r.group === 'pools';
/** "NEW TO YOU": hidden until home.js finds the posting is newer than the reader's last visit. */
const since = (r, c) => (isLive(r) && isIsoDate(r.p.first_seen) ? `<span class="badge since" data-since="${r.p.first_seen}" hidden>${esc(c.web.sinceBadge)}</span>` : '');
/** Save and Applied toggles for one posting. Their state lives in this browser only (paintMarks, flipMark), so they are drawn hidden and paintMarks shows them: with JS off they would do nothing. */
const markButtons = (p, c) => `<div class="marks" data-id="${esc(p.id)}" hidden><button type="button" class="mark" data-save aria-pressed="false">${esc(c.web.marks.save)}</button><button type="button" class="mark" data-applied aria-pressed="false">${esc(c.web.marks.applied)}</button></div>`;
/** "closes Dec 4", or what a row says with no closing date: the short line under a posting in a list. */
export const postingWhen = (p, c) => (p.closes_on ? `closes ${monthDay(p.closes_on)}` : noDate(p, c, c.feed.labels.poolNoClosing));

function tableRow(r, feed, today, c) {
  const { p, h, st } = r;
  const L = c.feed.labels;
  // A closed or unconfirmed row sits in the "Not open right now" fold, where the hospital name links to the posting too.
  const name = isLive(r) ? esc(h.name) : `<a href="/p/${esc(p.id)}">${esc(h.name)}</a>`;
  const hospital = `<td>${name} ${smp(c, feed.sample === true)}</td>`;
  const title = `<a href="/p/${esc(p.id)}">${esc(p.title)}</a>`;
  const checked = `<td class="muted">${esc(checkedShort(p.last_checked, today))}</td>`;
  if (r.group === 'closed') return `<tr class="closed" data-posting="${esc(p.id)}" data-tags="closed">${hospital}<td class="role">${title}</td><td>${esc(L.statuses.closed.charAt(0) + L.statuses.closed.slice(1).toLowerCase())}${p.closes_on ? ' ' + esc(dayShort(p.closes_on)) : ''}</td>${checked}<td>${esc(L.closedAction)}</td></tr>`;
  if (r.group === 'unconfirmed') {
    const link = /^https:\/\//.test(p.source_url || '') ? `<a class="link strong" href="${esc(p.source_url)}" ${out(p, h, 'unconfirmed')}>${esc(c.web.hospitalPage)} ↗</a>` : '';
    return `<tr data-posting="${esc(p.id)}" data-tags="unconfirmed">${hospital}<td class="role">${title}</td><td class="small muted note">${esc(p.note || L.statuses.unconfirmed)}</td>${checked}<td>${link}</td></tr>`;
  }
  const badge = r.group === 'pools' ? (r.isNew ? ` <span class="badge gap">${esc(added(p, c))}</span>` : '') : r.isNew ? ` <span class="badge new gap">${esc(L.new)}</span>` : '';
  const unstated = p.type === 'unstated' ? `<br><span class="small muted fw4">${esc(L.unstatedNote)}</span>` : '';
  const closes = p.closes_on
    ? `<td><b>${esc(dayShort(p.closes_on))}</b>${r.soon ? ` <span class="badge soon gap">${esc(leftBadge(st.daysLeft, c))}</span>` : ''}<br><span class="small muted">${esc(st.showTimeNotStated ? L.timeNotStated : clock(p.closes_at))}</span></td>`
    : `<td class="muted">${esc(noDate(p, c, L.noClosingDate))}</td>`;
  const apply = p.apply_url ? `<a class="link strong" href="${esc(p.apply_url)}" ${out(p, h, 'open')} ${applyData(p, h, c)}>${esc(applyText(p, c))} ↗</a>` : '';
  return `<tr data-posting="${esc(p.id)}" data-tags="${tags(r)}">${hospital}<td class="role">${title}${badge}${since(r, c)}${unstated}</td>${closes}${checked}<td>${apply}${markButtons(p, c)}</td></tr>`;
}

function mobileRow(r, feed, c) {
  const { p, h, st } = r;
  const L = c.feed.labels;
  const sample = smp(c, feed.sample === true);
  const row = (cls, title, small, badge) => `<a class="mrow${cls}" href="/p/${esc(p.id)}" data-posting="${esc(p.id)}" data-tags="${tags(r)}"><span class="t">${title}<small>${esc(h.short_name)} · ${esc(small)}</small></span><span class="rstack">${badge}${since(r, c)}${sample}</span></a>`;
  if (r.group === 'closed') return row(' is-closed', `<s>${esc(p.title)}</s>`, p.closes_on ? `closed ${dayShort(p.closes_on)}` : L.statuses.closed.toLowerCase(), `<span class="badge closed">${esc(L.statuses.closed)}</span>`);
  if (r.group === 'unconfirmed') return row('', esc(p.title), L.statuses.unconfirmed.toLowerCase(), '');
  const badge = r.soon ? `<span class="badge soon">${esc(leftBadge(st.daysLeft, c))}</span>`
    : r.isNew ? (r.group === 'pools' ? `<span class="badge">${esc(added(p, c))}</span>` : `<span class="badge new">${esc(L.new)}</span>`) : '';
  return row('', esc(p.title), p.closes_on ? `closes ${dayShort(p.closes_on)}` : noDate(p, c, L.poolNoClosing), badge);
}

const COLS = '<colgroup><col class="c1"><col class="c2"><col class="c3"><col class="c4"><col class="c5"></colgroup>';

/** The page-level check line. Short form for the phone layout. */
export function checkLine(feed, today, c, short = false) {
  const { day, time } = stampParts(feed.oldest_check);
  const count = feed.hospitals.length;
  if (day && day === today) {
    const text = fill(short ? c.web.checkedTodayShort : c.web.checkedToday, { count, time: `${time} ET` });
    return time ? text : text.split(', oldest')[0];
  }
  return day ? fill(short ? c.web.oldestCheckShort : c.web.oldestCheck, { count, date: monthDay(day) }) : '';
}

/**
 * Everything under "Openings": the filter chips, the stale banner and the groups, as tables and as phone lists.
 * options: poolGuide (link for "What's the difference?"), flags (which features ship, for the empty state's links),
 * between (markup placed after the live groups and before "Not open right now": the phone signup form).
 * A chip with nothing to show is disabled. "Saved" starts at 0: home.js counts the reader's saved postings.
 */
export function homeLists(feed, today, c, { poolGuide = '/guides', flags = {}, between = '' } = {}) {
  const v = viewRows(feed, today);
  const L = c.feed.labels;
  const W = c.web;
  const live = [...v.open, ...v.pools];
  const chip = (key, label, n, on = false) => `<button type="button" class="chip${on ? ' on' : ''}" data-filter="${key}" aria-pressed="${on}"${n ? '' : ' disabled'}>${esc(label)} ${n}</button>`;
  const head = `<div class="between sec-head"><h2 class="sec-title" id="openings">${esc(W.openingsTitle)}</h2><div class="chips" role="group" aria-label="${esc(W.openingsTitle)}">${chip('all', 'All', live.length, true)}${chip('new', 'New', live.filter((r) => r.isNew && r.group === 'open').length)}${chip('soon', 'Closing', live.filter((r) => r.soon).length)}${chip('pools', 'Pools', v.pools.length)}${chip('saved', W.savedChip, 0)}</div></div>`;
  const staleRows = v.rows.filter((r) => r.st.stale && r.st.status === 'open');
  const stale = staleRows.length
    ? `<p class="notice stale" role="status">${esc(fill(W.staleHome, { count: new Set(staleRows.map((r) => r.h.id)).size, date: monthDay(staleRows.map((r) => stampParts(r.p.last_checked).day).sort()[0]) }))}</p>` : '';
  // The quiet groups (closed, not confirmed) fold together into one native <details>, "Not open right now",
  // closed until tapped, at every width.
  const group = (key, rows, { cols, quiet = false, aside = '', note = '' }) => {
    if (!rows.length) return '';
    return `
      <section class="grp" data-group="${key}">
        <h3 class="grp-h">${esc(W.groups[key])} (${rows.length})${aside}</h3>
        <table class="w-table${quiet ? ' quiet' : ''}">${COLS}${cols ? `<thead><tr>${cols.map((t) => `<th scope="col">${esc(t)}</th>`).join('')}</tr></thead>` : ''}
          <tbody>${rows.map((r) => tableRow(r, feed, today, c)).join('')}</tbody>
        </table>
        <div class="mlist${quiet ? ' quiet' : ''}">${rows.map((r) => mobileRow(r, feed, c)).join('')}</div>${note}
      </section>`;
  };
  const quiet = v.closed.length + v.unconfirmed.length;
  // "Get an email when any of these open" goes to the form after the list: #signup on a phone, #signup-end on a desktop.
  const alert = flags.signup ? `<p class="notopen-alert">${['m-only" href="#signup', 'd-only" href="#signup-end'].map((to) => `<a class="link ${to}">${esc(W.notOpenSignup)}</a>`).join('')}</p>` : '';
  const checkedCol = fill(L.lastChecked, { when: '' }).trim();
  // Nothing open: say so, with the real oldest check (never "today" unless it is), and where to go next.
  const { day } = stampParts(feed.oldest_check);
  const actions = [flags.signup && `<a class="link" href="/email">${esc(W.noOpenActions[0])}</a>`, flags.questions && `<a class="link" href="/questions#general-sets">${esc(W.noOpenActions[1])}</a>`].filter(Boolean);
  const none = v.open.length + v.pools.length ? '' : `
      <p class="notice none-open" role="status">${esc(fill(W.noOpen, { count: feed.hospitals.length, date: day ? dateLong(day) : '' }))}${actions.length ? ` ${actions.join(', or ')}.` : ''}</p>`;
  return head + stale + none
    + group('open', v.open, { cols: ['Hospital', 'Role', 'Closes', checkedCol, ''] })
    + group('pools', v.pools, { cols: ['Hospital', 'Pool', 'Closes', checkedCol, ''], aside: ` <span class="aside small muted">${esc(W.poolsAside)}</span>`,
      note: `<p class="small muted grp-note">${esc(L.poolWebNote)} <a class="link" href="${esc(poolGuide)}">${esc(W.poolDifference)}</a></p>` })
    + between
    + (quiet ? `
      <details class="notopen" data-zone="notopen"><summary class="grp-h">${esc(W.notOpenTitle)} (${quiet})</summary>`
      + group('closed', v.closed, { quiet: true })
      + group('unconfirmed', v.unconfirmed, { quiet: true, note: `<p class="small muted grp-note">${esc(fill(W.unconfirmedNote, { days: feed.stale_after_days }))}</p>` })
      + `${alert}</details>` : '');
}

/**
 * The card beside the headline: what was added this week, else the next closing dates, else what is open now.
 * The count beside the title counts everything the title names; the card lists the first 3.
 */
export function homePeek(feed, today, c) {
  const v = viewRows(feed, today);
  const L = c.feed.labels;
  const live = [...v.open, ...v.pools];
  const fresh = live.filter((r) => r.isNew);
  const dated = v.open.filter((r) => r.p.closes_on);
  const [title, list] = fresh.length ? [c.web.peekNew, fresh] : dated.length ? [c.web.peekNext, dated] : [c.web.peekOpen, live];
  const shown = list.slice(0, 3);
  if (!shown.length) return '';
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const posts = list.filter((r) => r.group === 'open').length;
  const pools = list.length - posts;
  const summary = [posts ? count(posts, 'posting', 'postings') : '', pools ? count(pools, 'talent pool', 'talent pools') : ''].filter(Boolean).join(' · ');
  const row = (r) => `<a class="peek-row" href="/p/${esc(r.p.id)}"><span class="mono">${esc(r.h.initials)}</span><span class="t"><b>${esc(r.p.title)}</b><br><span class="small muted">${esc(r.h.short_name)} · ${esc(postingWhen(r.p, c))}</span></span>${
    r.group === 'pools' ? `<span class="rstack"><span class="badge pool">${esc(L.types.talent_pool)}</span>${r.isNew ? `<span class="badge">${esc(added(r.p, c))}</span>` : ''}</span>` : r.isNew ? `<span class="badge new">${esc(L.new)}</span>` : ''}</a>`;
  return `<div class="card peek" data-zone="peek"><div class="between peek-head"><span class="row"><b class="rd peek-title"><mark>${esc(title)}</mark></b>${smp(c, feed.sample === true)}</span><span class="small muted">${esc(summary)}</span></div>${shown.map(row).join('')}<p class="small muted peek-foot">${esc(checkLine(feed, today, c))}</p></div>`;
}

/**
 * The posting itself (the left column of /p/{id}): hospital, title, closing date, the Apply button, facts,
 * source and last-checked stamp. options: { cal: link to the calendar file or '', contact: mailto link or '' }.
 */
export function postingMain(p, h, feed, today, c, { cal = '', contact = '' } = {}) {
  const L = c.feed.labels;
  const W = c.web;
  const st = displayState(p, h, today, feed.stale_after_days);
  const open = st.status === 'open';
  const pool = p.type === 'talent_pool';
  const seen = isIsoDate(p.first_seen) ? daysBetween(p.first_seen, today) : null;
  const isNew = open && seen !== null && seen >= 0 && seen <= 7;
  const typeBadge = open ? `<span class="badge${pool ? ' pool' : ''}">${esc(L.types[p.type])}</span>`
    : st.status === 'closed' ? `<span class="badge closed">${esc(L.statuses.closed)}</span>` : `<span class="badge">${esc(L.statuses.unconfirmed.toUpperCase())}</span>`;
  const left = st.daysLeft === null || st.daysLeft < 1 ? '' : st.daysLeft === 1 ? W.dayLeft : fill(W.daysLeft, { n: st.daysLeft });
  let box = '';
  if (open && p.closes_on) {
    const line = p.closes_at ? fill(W.closesAt, { time: clock(p.closes_at) }) : st.daysLeft === 0 ? L.closesToday : `${L.timeNotStatedWeb} ${fill(L.applyBy, { date: monthDay(plusDays(p.closes_on, -1)) })}`;
    box = `<div class="box datebox"><div class="between"><span class="small muted">${esc(W.closingDate)}</span><span class="small muted">${esc(W.fromPosting)}</span></div><div class="between datebox-main"><span class="rd datebox-date">${esc(dayLong(p.closes_on))}</span>${left ? `<b class="d-only">${esc(left)}</b>` : ''}</div><div class="datebox-line">${esc(line)}${left ? ` <b class="m-only">${esc(left)}</b>` : ''}</div></div>`;
  } else if (open) {
    box = `<div class="box datebox"><div class="between"><span class="small muted">${esc(W.closingDate)}</span><span class="small muted">${esc(W.fromPosting)}</span></div><div class="rd datebox-date">${esc(noDate(p, c, L.noClosingDate))}</div>${pool ? `<div class="datebox-line"><b>${esc(L.poolBoxTitle)}</b> ${esc(L.poolBoxBody)}</div>` : ''}</div>`;
  } else if (st.status === 'closed') {
    box = `<div class="box datebox"><div class="rd datebox-date">${esc(L.closedAction)}</div><div class="datebox-line">${p.closes_on ? `${esc(dayLong(p.closes_on))}. ` : ''}${esc(L.closedBody)}</div></div>`;
  } else {
    box = `<div class="notice datebox"><b>${esc(L.statuses.unconfirmed)}.</b> ${esc(fill(L.unconfirmedBody, { days: feed.stale_after_days }))}${p.note ? ` ${esc(p.note)}` : ''}</div>`;
  }
  const { day } = stampParts(h.last_checked);
  const stale = st.stale && day ? `<p class="notice stale" role="status"><b>${esc(fill(L.staleTitle, { hospital: h.short_name, date: monthDay(day) }))}</b> ${esc(L.staleBody)}</p>` : '';
  const https = /^https:\/\//.test(p.source_url || '');
  const action = open && p.apply_url
    ? `<a class="btn primary" href="${esc(p.apply_url)}" ${out(p, h, 'open')} ${applyData(p, h, c)}>${esc(applyText(p, c))} ${icon('ext')}</a><p class="small muted pnote">${esc(L.applyNote)}${cal ? ` <a class="link" href="${esc(cal)}" data-hospital="${esc(h.id)}">${esc(W.addToCalendar)}</a>` : ''}</p>`
    : https ? `<a class="btn" href="${esc(p.source_url)}" ${out(p, h, st.status)}>${esc(W.hospitalPage)} ${icon('ext')}</a>` : '';
  const links = p.links.length ? `<ul class="plinks">${p.links.map((l) => `<li><a class="link" href="${esc(l.url)}" rel="noopener">${esc(l.label)}</a></li>`).join('')}</ul>` : '';
  const facts = [[W.facts.firstSeen, p.first_seen && dateLong(p.first_seen)], [W.facts.unit, p.unit], [W.facts.openTo, p.open_to], [W.facts.pay, p.pay_text], [W.facts.positions, p.positions]]
    .filter(([, value]) => value).map(([label, value]) => `<div><span>${esc(label)}</span><b>${esc(value)}</b></div>`).join('');
  let shown = '';
  if (https) { const u = new URL(p.source_url); shown = (u.hostname.replace(/^www\./, '') + u.pathname).replace(/\/$/, ''); if (shown.length > 44) shown = u.hostname.replace(/^www\./, ''); }
  const source = `<p class="muted psource">${https ? `${esc(W.source)} <a class="link strong" href="${esc(p.source_url)}" rel="noopener">${esc(shown)}</a>. ` : ''}${esc(fill(L.lastChecked, { when: '' }))}<b class="navy">${esc(checkedLong(p.last_checked, today))}</b>. ${esc(L.finalWord)}${contact ? ` <a class="link" href="${esc(contact)}">${esc(W.tellUs)}</a>` : ''}</p>`;
  return `${stale}<div class="row phosp"><span class="mono">${esc(h.initials)}</span><span><b>${esc(h.name)}</b><br><span class="small muted">${esc(h.city || '')}${p.unit ? `<span class="d-only"> · ${esc(p.unit)}</span>` : ''}</span></span></div>
          <h1 class="w-h1 ptitle">${esc(p.title)}</h1>
          <div class="row">${isNew ? `<span class="badge new">${esc(L.new)}</span>` : ''}${typeBadge}${smp(c, feed.sample === true)}</div>
          ${box}
          ${action}${open ? markButtons(p, c) : ''}${links}
          ${facts ? `<div class="facts pfacts">${facts}</div>` : ''}
          ${source}`;
}

// ---------------------------------------------------------------- browser helpers for home.js and posting.js
// Saved and applied postings: { [postingId]: { saved?: true, applied?: 'YYYY-MM-DD' } } in this browser only, never sent.
const MARKS_KEY = 'et_saved_v1';
const readMarks = () => { try { return JSON.parse(localStorage.getItem(MARKS_KEY)) || {}; } catch { return {}; } };
const markKey = (button) => (button.hasAttribute('data-save') ? 'saved' : 'applied');

/** Shows and sets every Save and Applied toggle under `root` from storage, and returns what is stored. */
export function paintMarks(root) {
  const marks = readMarks();
  for (const el of root.querySelectorAll('.marks')) el.hidden = false;
  for (const b of root.querySelectorAll('[data-save], [data-applied]')) b.setAttribute('aria-pressed', String(Boolean(marks[b.closest('[data-id]').dataset.id]?.[markKey(b)])));
  return marks;
}

/** Flips one toggle and stores it. Returns the saved_toggle properties: { posting, state }. */
export function flipMark(button, today) {
  const id = button.closest('[data-id]').dataset.id;
  const key = markKey(button);
  const on = button.getAttribute('aria-pressed') !== 'true';
  const marks = readMarks();
  const mark = { ...marks[id] };
  if (on) mark[key] = key === 'applied' ? today : true; else delete mark[key];
  if (Object.keys(mark).length) marks[id] = mark; else delete marks[id];
  try { localStorage.setItem(MARKS_KEY, JSON.stringify(marks)); } catch { /* private mode: the toggle still shows on this page */ }
  button.setAttribute('aria-pressed', String(on));
  return { posting: id, state: on ? key : `un${key}` };
}

/** After an Apply click: the link turns white and says "Opened {host}", and the apply panel shows for that hospital. */
export function showApplyPanel(link, panel, c) {
  link.classList.remove('primary');
  link.textContent = `${fill(c.web.openedHost, { host: link.dataset.host })} ↗`;
  const practice = panel.querySelector('[data-practice]');
  if (practice) {
    practice.href = `/questions/${link.dataset.hospital}`;
    practice.textContent = fill(c.web.applyPanelPractice, { hospital: link.dataset.hname });
  }
  panel.hidden = false;
}
