// Run with: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ontarioToday, daysBetween, isIsoDate, status, deadlineInfo, eligibility,
  icsForDeadline, validateData, sortEntries, foldIcsLine, googleCalendarUrl, countHospitals, staleOpenEntries, openSummary, shownDeadline } from '../assets/logic.js';
import { execFileSync } from 'node:child_process';

const data = JSON.parse(readFileSync(new URL('../data/hospitals.json', import.meta.url)));
const byId = Object.fromEntries(data.entries.map(e => [e.id, e]));
// Southlake's entry as verified on Nov 11, 2026 (open, 40 positions, end date Nov 30). The posting was removed on Nov 14;
// the generic status/calendar/eligibility tests keep using this frozen copy as their 'open with a closing date' example.
const SOUTHLAKE_NOV11 = {"id": "southlake", "hospital": "Southlake Health", "region": "gta", "location": "Newmarket", "program_name": "Clinical Extern", "posting_type": "open_vacancies", "positions_listed": 40, "deadline": "2026-11-30", "pay_text": "$21.80/hr", "source_url": "https://southlake.wd10.myworkdayjobs.com/en-US/Southlake/job/Clinical-Extern_JR-102401", "source_kind": "posting", "source_ok": true, "last_verified": "2026-11-11", "eligibility": {"listed": true, "programs": {"BSCN": {"minYear": 2, "maxYear": 4}, "PN": {"finalYearOnly": true}}, "bcls": null, "also_listed": ["Recent acute care experience (preferred)"]}};
// SHN's entry as verified on Nov 23, 2026 (talent pool, closing Nov 30). The posting was gone by Nov 27;
// the generic talent-pool/BCLS/calendar tests keep using this frozen copy.
const SHN_NOV23 = {"id":"shn","hospital":"Scarborough Health Network","region":"gta","location":"Scarborough","program_name":"Clinical Nurse Extern (talent pool)","posting_type":"open_talent_pool","pool_note":"The posting says it builds a candidate pool for upcoming vacancies and is not a specific vacant position.","deadline":"2026-11-30","pay_text":"$25.379/hr","source_url":"https://shn.wd10.myworkdayjobs.com/en-US/SHN_External_Career_Site/job/Clinical-Nurse-Extern--Talent-Pool--2026-_JR105532","source_kind":"posting","source_ok":true,"last_verified":"2026-11-23","eligibility":{"listed":true,"programs":{"BSCN":{"minYear":3,"maxYear":4,"finalYearOk":true}},"bcls":true,"also_listed":["Evidence of excellent academic standing"]},"short":"Not a current vacancy"};
const fx = { ...byId, southlake: SOUTHLAKE_NOV11, shn: SHN_NOV23 };
const fresh = (e, verified) => ({ ...e, last_verified: verified });

// ---------- Ontario dates (hand-computed reference values) ----------
test('ontarioToday uses the America/Toronto calendar date, not UTC', () => {
  assert.equal(ontarioToday(new Date('2026-11-10T04:30:00Z')), '2026-11-09'); // 23:30 EST
  assert.equal(ontarioToday(new Date('2026-11-10T05:00:00Z')), '2026-11-10'); // 00:00 EST
  assert.equal(ontarioToday(new Date('2026-11-01T03:59:00Z')), '2026-10-31'); // 23:59 EDT
  assert.equal(ontarioToday(new Date('2026-11-01T05:30:00Z')), '2026-11-01'); // 01:30 EDT, DST ends at 06:00Z
  assert.equal(ontarioToday(new Date('2026-07-01T03:59:00Z')), '2026-06-30'); // EDT, UTC-4
  assert.equal(ontarioToday(new Date('2026-07-01T04:00:00Z')), '2026-07-01');
});

test('daysBetween counts calendar days across month, year, leap and DST changes', () => {
  assert.equal(daysBetween('2026-11-09', '2026-11-30'), 21);
  assert.equal(daysBetween('2026-11-30', '2026-11-30'), 0);
  assert.equal(daysBetween('2026-12-01', '2026-11-30'), -1);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
  assert.equal(daysBetween('2027-02-28', '2027-03-01'), 1);
  assert.equal(daysBetween('2028-02-28', '2028-03-01'), 2); // leap year
  assert.equal(daysBetween('2026-10-31', '2026-11-02'), 2); // across DST end
  assert.equal(daysBetween('2026-03-07', '2026-03-09'), 2); // across DST start
});

test('isIsoDate rejects impossible dates', () => {
  assert.ok(isIsoDate('2026-11-30'));
  assert.ok(!isIsoDate('2026-11-31'));
  assert.ok(!isIsoDate('2026-02-29'));
  assert.ok(isIsoDate('2028-02-29'));
  assert.ok(!isIsoDate('Nov 30'));
});

// ---------- Deadline display ----------
test('deadlineInfo: boundaries, and no invented closing time', () => {
  const s = fx.southlake;
  assert.equal(deadlineInfo(s, '2026-11-09').daysAway, 21);
  assert.equal(deadlineInfo(s, '2026-11-09').when, 'in 21 days');
  assert.equal(deadlineInfo(s, '2026-11-29').when, 'tomorrow');
  assert.equal(deadlineInfo(s, '2026-11-30').when, 'today');
  assert.equal(deadlineInfo(s, '2026-12-01').when, 'passed');
  assert.equal(deadlineInfo(s, '2026-11-09').note, 'Closing time not published');
  assert.equal(deadlineInfo(byId.mackenzie, '2026-11-09'), null);
});

// ---------- Status ----------
test('status on the verification day keeps vacancy, pool and window distinct', () => {
  const t = '2026-11-09';
  assert.equal(status(fx.southlake, t).key, 'open_vacancies');
  assert.match(status(fx.southlake, t).detail, /40 positions listed/);
  assert.equal(status(fx.shn, t).key, 'open_talent_pool');
  assert.equal(status(byId.mackenzie, t).key, 'open_talent_pool');
  assert.equal(status(byId.sunnybrook, t).key, 'open_unspecified');
  assert.equal(status(byId.cheo, t).key, 'typical_window');
  assert.match(status(byId.cheo, t).detail, /not a guaranteed opening/);
  assert.equal(status(byId.thp, t).key, 'open_unspecified'); // live posting since Nov 10 data update
  assert.equal(status({ ...byId.mgh, posting_type: 'unconfirmed', unconfirmed_reason: 'Blocked.' }, '2026-12-03').key, 'unconfirmed'); // a blocked check is Unconfirmed even on its last-seen day
  assert.match(status({ ...byId.mgh, posting_type: 'open_vacancies', positions_listed: 1 }, t).detail, /^1 position listed/); // singular
  assert.match(status(fx.southlake, t).detail, /^40 positions listed/);
  assert.equal(status(byId.lhsc, t).key, 'check_employer');
  assert.equal(status(byId.uhn, t).key, 'closed');
  assert.equal(status(byId.osler, t).key, 'closed');
  assert.equal(status(byId.hhs, t).key, 'check_employer'); // official board searched Nov 14: no extern posting (not a blocked check)
});

test('status: deadline day is still open; the day after is closed', () => {
  const s = fresh(fx.southlake, '2026-11-28');
  assert.equal(status(s, '2026-11-30').key, 'open_vacancies');
  assert.equal(status(s, '2026-12-01').key, 'closed');
});

// Staleness tests are relative to the verification date, so they keep passing after each data refresh.
const plusDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };

test('status: 7 days after verification is still current; 8 days is unconfirmed', () => {
  const v = fx.southlake.last_verified;
  assert.equal(status(fx.southlake, plusDays(v, 7)).key, 'open_vacancies');
  const st = status(fx.southlake, plusDays(v, 8));
  assert.equal(st.key, 'unconfirmed');
  assert.match(st.detail, /8 days/);
});

test('status: every entry is unconfirmed once stale, so no stale "Open" can show', () => {
  for (const e of data.entries) assert.equal(status(e, plusDays(e.last_verified, 8)).key, 'unconfirmed', e.id);
});

test('status: open needs an https posting link that was reachable', () => {
  const t = '2026-11-09';
  assert.equal(status({ ...fx.southlake, source_url: '' }, t).key, 'unconfirmed');
  assert.equal(status({ ...fx.southlake, source_url: 'http://x.example' }, t).key, 'unconfirmed');
  assert.equal(status({ ...fx.southlake, source_ok: false }, t).key, 'unconfirmed');
  assert.equal(status({ ...fx.southlake, source_kind: 'program_page' }, t).key, 'unconfirmed');
  assert.equal(status({ ...fx.southlake, last_verified: 'yesterday' }, t).key, 'unconfirmed');
  assert.equal(status({ ...fx.southlake, posting_type: 'made_up' }, t).key, 'unconfirmed');
});

test('sortEntries: open first (positions, then unstated, then talent pools), nearest deadline first; closed last', () => {
  const ids = sortEntries(data.entries, '2026-12-03').map(e => e.id);
  // positions listed first (no dates shown), then live postings by name, then talent pools
  assert.deepEqual(ids.slice(0, 4), ['humber', 'mgh', 'mgh-help', 'mgh-hro']);  // vacancies stated: Humber (13 postings), Michael Garron x3
  assert.deepEqual(ids.slice(4, 7), ['sunnybrook', 'thp', 'mackenzie']);
  assert.ok(ids.indexOf('southlake') > ids.indexOf('hhs'));                       // removed before its end date (Nov 14)
  assert.ok(ids.indexOf('nygh') > ids.indexOf('hhs'));                            // removed before its closing date (Nov 12); board re-checked by hand Nov 23
  assert.ok(ids.indexOf('mackenzie') < ids.indexOf('cheo'));
  assert.ok(ids.indexOf('cheo') < ids.indexOf('lhsc'));
  assert.ok(ids.indexOf('hhs') < ids.indexOf('uhn'));
  assert.ok(ids.indexOf('mgh') < ids.indexOf('lhsc'));                            // Michael Garron was read by hand Dec 3, so it is Open and sorts above no-posting entries
  assert.deepEqual(ids.slice(-7).sort(), ['nygh', 'osler', 'shn', 'sjhh', 'southlake', 'uhn', 'wch']); // closed entries last (shn gone before Nov 30; sjhh closed after Dec 1)
});

// ---------- Eligibility (wording: "Meets listed criteria", never "eligible") ----------
const P = (program, year, extra = {}) => ({ program, year, finalYear: false, bcls: '', ...extra });

test('Southlake: BScN years 2–4, or final-year PN; BCLS not listed', () => {
  const s = fx.southlake;
  assert.equal(eligibility(s, P('BSCN', 2)).verdict, 'meets');
  assert.equal(eligibility(s, P('BSCN', 4)).verdict, 'meets');
  assert.equal(eligibility(s, P('BSCN', 1)).verdict, 'not_met');
  assert.equal(eligibility(s, P('PN', 2, { finalYear: true })).verdict, 'meets');
  assert.equal(eligibility(s, P('PN', 1)).verdict, 'not_met');
  assert.equal(eligibility(s, P('IEN', null)).verdict, 'check');
  assert.equal(eligibility(s, P('BSCN', 2, { bcls: 'no' })).verdict, 'meets'); // BCLS not on this posting
  assert.equal(eligibility(s, P('BSCN', 2)).label, 'Meets listed criteria');
});

test('SHN: BScN year 3 or final year, and current BCLS', () => {
  const s = fx.shn;
  assert.equal(eligibility(s, P('BSCN', 3, { bcls: 'yes' })).verdict, 'meets');
  assert.equal(eligibility(s, P('BSCN', 3, { bcls: 'no' })).verdict, 'not_met');
  assert.equal(eligibility(s, P('BSCN', 3, { bcls: 'unsure' })).verdict, 'check');
  assert.equal(eligibility(s, P('BSCN', 2, { bcls: 'yes' })).verdict, 'not_met');
  assert.equal(eligibility(s, P('PN', 2, { finalYear: true, bcls: 'yes' })).verdict, 'not_met');
});

test('Mackenzie: "entering" years never give a hard match; returns check', () => {
  const m = byId.mackenzie;
  assert.equal(eligibility(m, P('BSCN', 1, { bcls: 'yes' })).verdict, 'check');
  assert.equal(eligibility(m, P('BSCN', 3, { bcls: 'yes' })).verdict, 'check');
  assert.equal(eligibility(m, P('PN', 1, { bcls: 'yes' })).verdict, 'check');
  assert.equal(eligibility(m, P('PN', 1, { finalYear: true, bcls: 'yes' })).verdict, 'meets');
  assert.equal(eligibility(m, P('BSCN', 3, { bcls: 'no' })).verdict, 'not_met');
});

test('THP (live posting, Nov 10): any year BScN/PN; IENs listed', () => {
  const t = byId.thp;
  assert.equal(eligibility(t, P('BSCN', 4)).verdict, 'meets');
  assert.equal(eligibility(t, P('BSCN', 1)).verdict, 'meets');
  assert.equal(eligibility(t, P('PN', 1)).verdict, 'meets');
  assert.equal(eligibility(t, P('IEN', null)).verdict, 'meets');
});

test('new Nov 10 entries: NYGH, WCH, MGH, Humber criteria', () => {
  assert.equal(eligibility(byId.nygh, P('BSCN', 2, { bcls: 'yes' })).verdict, 'meets');
  assert.equal(eligibility(byId.nygh, P('BSCN', 2, { bcls: 'no' })).verdict, 'not_met'); // BCLS required
  assert.equal(eligibility(byId.nygh, P('PN', 1)).verdict, 'not_met');          // final-year PN only
  assert.equal(eligibility(byId.wch, P('BSCN', 1, { bcls: 'yes' })).verdict, 'meets');
  assert.equal(eligibility(byId.wch, P('PN', 2, { bcls: 'yes' })).verdict, 'not_met');   // BScN only
  assert.equal(eligibility(byId.mgh, P('BSCN', 1)).verdict, 'not_met');
  assert.equal(eligibility(byId.mgh, P('IEN', null)).verdict, 'check');
  assert.equal(eligibility(byId.humber, P('BSCN', 3)).verdict, 'meets');
  assert.equal(eligibility(byId.humber, P('PN', 2)).verdict, 'check');          // program type not named
  assert.equal(byId.humber.postings.length, 13);                                 // Dec 3: 24004 and 23753 gone, 24574 (6 West ICU) added
  assert.equal(status(byId.humber, '2026-11-12').key, 'open_vacancies');       // each posting: 'existing vacancy'
  assert.equal(byId.humber.positions_listed, undefined);                         // no count is stated, so none is invented
  assert.doesNotMatch(status(byId.humber, '2026-11-12').detail, /vacancy or a pool/);
  assert.equal(new Set(byId.humber.postings.map(q => q.url)).size, 13);          // thirteen distinct job ids
  assert.equal(eligibility(byId['mgh-help'], P('BSCN', 2)).verdict, 'check');    // "entering" wording
  assert.equal(eligibility(byId['mgh-hro'], P('BSCN', 1)).verdict, 'not_met');
  assert.equal(status(byId['mgh-help'], '2026-12-03').key, 'open_vacancies');   // read by hand Dec 3: 4 positions listed
  assert.equal(status(byId['mgh-help'], '2026-12-03').detail, '4 positions listed on the posting.');
  assert.equal(status(byId.nygh, '2026-11-12').key, 'closed');                   // hospital removed the posting early
  assert.equal(byId.nygh.deadline, null);                                         // so no calendar file or countdown is offered
});

test('postings list: 2+ distinct postings, https, same official host', () => {
  const base = { ...byId.sunnybrook, id: 'x', source_url: 'https://careersen-hrrh.icims.com/jobs/search?ss=1&searchKeyword=extern' };
  const ok = { ...base, postings: [{ label: 'A', url: 'https://careersen-hrrh.icims.com/jobs/1/job' }, { label: 'B', url: 'https://careersen-hrrh.icims.com/jobs/2/job' }] };
  assert.deepEqual(validateData({ entries: [ok] }), []);
  const probs = validateData({ entries: [
    { ...base, id: 'one', postings: [{ label: 'A', url: 'https://careersen-hrrh.icims.com/jobs/1/job' }] },
    { ...base, id: 'agg', postings: [{ label: 'A', url: 'https://careersen-hrrh.icims.com/jobs/1/job' }, { label: 'B', url: 'https://www.indeed.com/viewjob?jk=1' }] },
    { ...base, id: 'http', postings: [{ label: 'A', url: 'http://careersen-hrrh.icims.com/jobs/1/job' }, { label: 'B', url: 'https://careersen-hrrh.icims.com/jobs/2/job' }] },
  ] }).join('\n');
  assert.match(probs, /one: postings must list 2 or more/);
  assert.match(probs, /agg: posting url not on the official host/);
  assert.match(probs, /http: posting url must be https/);
});

test('a certification the posting does not mention is flagged, never treated as not required', () => {
  const txt = r => r.items.map(i => i.text).join(' | ');
  for (const id of ['thp', 'southlake', 'mgh-hro']) {
    assert.match(txt(eligibility(fx[id], P('BSCN', 3, { bcls: 'no' }))), /isn't mentioned on the posting/, id);
    assert.match(txt(eligibility(fx[id], null)), /isn't mentioned on the posting/, id);
  }
  for (const id of ['shn', 'nygh', 'humber', 'mgh-help']) // BCLS required, or CPR/BLS listed
    assert.doesNotMatch(txt(eligibility(fx[id], P('BSCN', 3))), /isn't mentioned/, id);
});

test('CHEO and LHSC per-program years', () => {
  assert.equal(eligibility(byId.cheo, P('BSCN', 3)).verdict, 'meets');
  assert.equal(eligibility(byId.cheo, P('BSCN', 2)).verdict, 'not_met');
  assert.equal(eligibility(byId.cheo, P('PN', 2)).verdict, 'meets');
  assert.equal(eligibility(byId.lhsc, P('PN', 2)).verdict, 'meets');
  assert.equal(eligibility(byId.lhsc, P('PN', 1)).verdict, 'not_met');
  assert.equal(eligibility(byId.lhsc, P('BSCN', 2)).verdict, 'not_met');
});

test('Unconfirmed criteria always return check, and an incomplete profile asks for input', () => {
  assert.equal(eligibility(byId.hhs, P('BSCN', 3)).verdict, 'check');
  assert.equal(eligibility(byId.osler, P('BSCN', 3)).verdict, 'check');
  assert.equal(eligibility(fx.southlake, P('', null)).verdict, 'incomplete');
  assert.equal(eligibility(fx.southlake, P('BSCN', null)).verdict, 'incomplete');
  assert.equal(eligibility(byId.sickkids, P('BSCN', 3)).verdict, 'check'); // "halfway through" can't be mapped to a year
});

// ---------- Calendar export ----------
test('ics: all-day event on the closing date, no invented time, CRLF line endings', () => {
  const ics = icsForDeadline(fx.southlake, new Date('2026-11-09T12:00:00Z'));
  assert.match(ics, /DTSTART;VALUE=DATE:20261130\r\n/);
  assert.match(ics, /DTEND;VALUE=DATE:20261201\r\n/);
  assert.doesNotMatch(ics, /DTSTART:\d{8}T/);
  assert.match(ics.replace(/\r\n /g, ''), /Closing time not published/); // unfold before matching (lines are folded per RFC 5545)
  assert.match(ics, /TRIGGER:-P3D/);
  assert.ok(ics.split('\r\n').every(l => !l.includes('\n')));
  assert.equal(icsForDeadline(byId.mackenzie), null);
  const ye = icsForDeadline({ ...fx.southlake, deadline: '2026-12-31' });
  assert.match(ye, /DTEND;VALUE=DATE:20270101/);
});

// ---------- Data file ----------
test('data file passes validation', () => {
  assert.deepEqual(validateData(data), []);
  assert.equal(data.entries.length, 18);
  assert.equal(countHospitals(data.entries), 16); // Michael Garron has 3 listings
});

test('validation catches the mistakes the rules forbid', () => {
  const bad = { entries: [
    { ...fx.southlake, id: 'a', source_kind: 'program_page' },
    { ...byId.cheo, id: 'b', positions_listed: 10 },
    { ...fx.shn, id: 'c', deadline: '2026-11-31' },
  ] };
  const probs = validateData(bad).join(' | ');
  assert.match(probs, /a: open status needs a posting/);
  assert.match(probs, /b: positions_listed only allowed/);
  assert.match(probs, /c: bad deadline date/);
});

// ---------- Added in the v0.2 redesign ----------
test('ics: every physical line is at most 75 octets, and unfolding restores the content', () => {
  const ics = icsForDeadline(fx.shn);
  const enc = new TextEncoder();
  for (const line of ics.split('\r\n')) assert.ok(enc.encode(line).length <= 75, `too long: ${line}`);
  const unfolded = ics.replace(/\r\n /g, '');
  assert.match(unfolded, /URL:https:\/\/shn\.wd10\.myworkdayjobs\.com\/en-US\/SHN_External_Career_Site\/job\/Clinical-Nurse-Extern--Talent-Pool--2026-_JR105532\r\n/);
  assert.match(unfolded, /SUMMARY:Closing date: Scarborough Health Network – Clinical Nurse Extern \(talent pool\)\r\n/);
  const long = 'DESCRIPTION:' + 'é'.repeat(80); // multi-byte characters are never split
  assert.ok(foldIcsLine(long).split('\r\n').every(l => enc.encode(l).length <= 75));
  assert.equal(foldIcsLine(long).replace(/\r\n /g, ''), long);
});

test('ics: generated files are reproducible (DTSTAMP from the verification date)', () => {
  assert.equal(icsForDeadline(fx.southlake), icsForDeadline(fx.southlake));
  assert.match(icsForDeadline(fx.southlake), new RegExp(`DTSTAMP:${fx.southlake.last_verified.replace(/-/g, '')}T120000Z`));
});

test('Google Calendar link: an all-day event with an exclusive end date and no time', () => {
  const u = new URL(googleCalendarUrl(fx.southlake));
  assert.equal(u.hostname, 'calendar.google.com');
  assert.equal(u.searchParams.get('dates'), '20261130/20261201');
  assert.doesNotMatch(u.searchParams.get('dates'), /T/);
  assert.match(u.searchParams.get('details'), /Closing time not published/);
  assert.equal(googleCalendarUrl(byId.mackenzie), null);
});

test('static cal/*.ics files match the data (run scripts/build-ics.mjs after any data change)', () => {
  execFileSync(process.execPath, [new URL('../scripts/build-ics.mjs', import.meta.url).pathname]);
  for (const e of data.entries) {
    let file = null;
    try { file = readFileSync(new URL(`../cal/${e.id}.ics`, import.meta.url), 'utf8'); } catch {}
    if (e.deadline) assert.equal(file, icsForDeadline(e), e.id); else assert.equal(file, null, e.id);
  }
});

// Builds in tests must not inherit Cloudflare's build variables (CF_PAGES, UMAMI_WEBSITE_ID, ...),
// otherwise the suite behaves differently on Cloudflare than locally.
const BUILD_VARS = ['CF_PAGES', 'CF_PAGES_BRANCH', 'CF_PAGES_URL', 'CF_PAGES_COMMIT_SHA', 'UMAMI_WEBSITE_ID', 'GSC_VERIFICATION', 'ET_TODAY', 'ET_DATA'];
const cleanEnv = (extra = {}) => { const e = { ...process.env }; for (const k of BUILD_VARS) delete e[k]; return { ...e, ...extra }; };

test('production build: allow-listed files only, no internal note, canonical + sitemap use final URLs', () => {
  const root = new URL('../', import.meta.url).pathname;
  // Build into a temporary folder so running the tests never overwrites a real dist/.
  const out = mkdtempSync(join(tmpdir(), 'et-dist-'));
  execFileSync(process.execPath, [root + 'scripts/build-dist.mjs', '--out', out, '--allow-stale'], { stdio: 'pipe', env: cleanEnv() });
  const rd = f => readFileSync(join(out, f), 'utf8');
  const site = JSON.parse(readFileSync(root + 'site.json', 'utf8')).origin;
  assert.equal(site, 'https://ontarioexterns.ca');
  const pub = JSON.parse(rd('data/hospitals.json'));
  assert.equal(pub.note, undefined);
  assert.equal(pub.entries.length, data.entries.length);
  const html = rd('index.html');
  assert.match(html, /<link rel="canonical" href="https:\/\/ontarioexterns\.ca\/">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/ontarioexterns\.ca\/">/);
  assert.match(rd('what-is-a-clinical-extern-ontario.html'), /<link rel="canonical" href="https:\/\/ontarioexterns\.ca\/what-is-a-clinical-extern-ontario">/);
  assert.doesNotMatch(html, /JobPosting|data-website-id|pages\.dev/); // no structured job data; no analytics without an id
  assert.match(rd('sitemap.xml'), /<loc>https:\/\/ontarioexterns\.ca\/what-is-a-clinical-extern-ontario<\/loc>/);
  assert.match(rd('robots.txt'), /^Sitemap: https:\/\/ontarioexterns\.ca\/sitemap\.xml$/m);
  assert.match(rd('_headers'), /^https:\/\/:project\.pages\.dev\/\*\n  X-Robots-Tag: noindex$/m);
  const cfg = rd('assets/config.js');
  assert.match(cfg, /DEBUG: false/);
  assert.match(cfg, /UMAMI_DOMAINS: "ontarioexterns\.ca,www\.ontarioexterns\.ca"/);
  const redirects = rd('_redirects');
  assert.match(redirects, /^\/t1 \/\?utm_source=tiktok&utm_medium=social&utm_campaign=extern-nov26&utm_content=p1-deadlines 302$/m);
  assert.match(redirects, /^\/T1 /m);
  assert.match(redirects, /^\/i1 \/\?utm_source=instagram&/m);
  // With an analytics id, the tag is locked to the real domain.
  execFileSync(process.execPath, [root + 'scripts/build-dist.mjs', '--out', out, '--allow-stale', '--umami-id', '00000000-0000-4000-8000-000000000000'], { stdio: 'pipe', env: cleanEnv() });
  assert.match(rd('index.html'), /data-website-id="00000000-0000-4000-8000-000000000000" data-domains="ontarioexterns\.ca,www\.ontarioexterns\.ca" data-do-not-track="true"/);
  // Cloudflare preview branch: analytics forced off even if the variable is set.
  execFileSync(process.execPath, [root + 'scripts/build-dist.mjs', '--out', out, '--allow-stale'], { stdio: 'pipe',
    env: cleanEnv({ CF_PAGES: '1', CF_PAGES_BRANCH: 'preview/test', UMAMI_WEBSITE_ID: '00000000-0000-4000-8000-000000000000' }) });
  assert.doesNotMatch(rd('index.html'), /data-website-id/);
  // Cloudflare production: the id comes from the environment.
  execFileSync(process.execPath, [root + 'scripts/build-dist.mjs', '--out', out, '--allow-stale'], { stdio: 'pipe',
    env: cleanEnv({ CF_PAGES: '1', CF_PAGES_BRANCH: 'main', UMAMI_WEBSITE_ID: '00000000-0000-4000-8000-000000000000' }) });
  assert.match(rd('index.html'), /data-website-id="00000000-0000-4000-8000-000000000000"/);
  rmSync(out, { recursive: true, force: true });
});

test('production build fails on stale data (blocks the deploy)', () => {
  const root = new URL('../', import.meta.url).pathname;
  const out = mkdtempSync(join(tmpdir(), 'et-dist-'));
  // Pretend today is 10 days after the last check.
  const v = data.dataset_checked; const [y, m, d] = v.split('-').map(Number);
  const later = new Date(Date.UTC(y, m - 1, d + 10)).toISOString().slice(0, 10);
  let failed = false;
  try { execFileSync(process.execPath, [root + 'scripts/build-dist.mjs', '--out', out], { stdio: 'pipe', env: cleanEnv({ CF_PAGES: '1', CF_PAGES_BRANCH: 'main', ET_TODAY: later }) }); }
  catch (e) { failed = true; assert.match(String(e.stderr), /BUILD FAILED: data last checked/); }
  assert.ok(failed, 'build should fail');
  rmSync(out, { recursive: true, force: true });
});

test('data: postings removed before their closing date are closed, with no date, countdown or calendar file', () => {
  for (const [id, checked] of [['nygh', '2026-12-03'], ['southlake', '2026-12-03']]) {
    assert.equal(status(byId[id], '2026-11-14').key, 'closed', id);
    assert.equal(byId[id].deadline, null, id);
    assert.equal(byId[id].last_verified, checked, id);
  }
  assert.equal(byId.southlake.positions_listed, undefined);   // no vacancy count shown for a removed posting
});

test('release gate: only entries SHOWN as open on a check older than 2 days block a deploy', () => {
  const base = { source_url: 'https://example.org/job/1', source_kind: 'posting', source_ok: true, hospital: 'H', program_name: 'P', region: 'gta' };
  const d = { dataset_checked: '2026-11-11', entries: [
    { ...base, id: 'open-3d', posting_type: 'open_vacancies', positions_listed: 2, last_verified: '2026-11-11' },
    { ...base, id: 'open-2d', posting_type: 'open_unspecified', last_verified: '2026-11-12' },
    { ...base, id: 'pool-3d', posting_type: 'open_talent_pool', last_verified: '2026-11-11' },
    { ...base, id: 'closed-3d', posting_type: 'closed', last_verified: '2026-11-11' },
    { ...base, id: 'unconf-3d', posting_type: 'unconfirmed', unconfirmed_reason: 'Board blocks automated checks.', last_verified: '2026-11-11' },
    { ...base, id: 'open-past-deadline', posting_type: 'open_unspecified', deadline: '2026-11-12', last_verified: '2026-11-11' },
  ] };
  assert.deepEqual(staleOpenEntries(d, '2026-11-14').map(e => e.id), ['open-3d', 'pool-3d']);
  // after 7 days the entry already shows Unconfirmed, so it no longer counts as open (the 7-day backstop in build-dist covers it)
  assert.deepEqual(staleOpenEntries(d, '2026-11-19').map(e => e.id), ['open-2d']);
});

test('dataset_checked (the page date line) may not claim a later check than the oldest entry', () => {
  const e = (id, v) => ({ id, hospital: 'H', program_name: 'P', region: 'gta', posting_type: 'closed', source_url: 'https://example.org/', last_verified: v });
  assert.deepEqual(validateData({ dataset_checked: '2026-11-11', entries: [e('a', '2026-11-11'), e('b', '2026-11-14')] }), []);
  assert.match(validateData({ dataset_checked: '2026-11-14', entries: [e('a', '2026-11-11'), e('b', '2026-11-14')] }).join(), /later than the oldest entry check \(2026-11-11\)/);
});

// ---------- Conservative release (Nov 14): CAPTCHA-blocked postings stay Unconfirmed, corrections still ship ----------
const blockedBase = { hospital: 'Blocked Hospital', program_name: 'Clinical Extern', region: 'gta', location: 'Toronto',
  source_url: 'https://tehn.njoyn.com/CL3/xweb/xweb.asp?clid=1&Page=JobDetails&Jobid=J1', source_kind: 'posting', source_ok: true,
  deadline: '2026-11-20', pay_text: '$20.60/hr', eligibility: { listed: false, programs: {}, bcls: null, also_listed: [] } };
const scenario = (blocked) => ({ dataset_checked: '2026-11-09', entries: [
  { ...blockedBase, id: 'blocked', last_verified: '2026-11-09', ...blocked },
  // the correction being shipped: a posting removed early, checked today
  { ...blockedBase, id: 'fixed', hospital: 'Fixed Hospital', source_url: 'https://example.wd10.myworkdayjobs.com/job/1', posting_type: 'closed', deadline: null, last_verified: '2026-11-14' },
  { ...blockedBase, id: 'fresh', hospital: 'Fresh Hospital', source_url: 'https://example.icims.com/jobs/2/job', posting_type: 'open_unspecified', deadline: null, last_verified: '2026-11-13' },
] });
const UNCONF = { posting_type: 'unconfirmed', unconfirmed_reason: 'Last seen open on Nov 9. The job site blocks automated checks.' };
function prodBuild(d, today) {
  const root = new URL('../', import.meta.url).pathname;
  const dir = mkdtempSync(join(tmpdir(), 'et-gate-'));
  writeFileSync(join(dir, 'hospitals.json'), JSON.stringify(d));
  try {
    execFileSync(process.execPath, [root + 'scripts/build-dist.mjs', '--out', join(dir, 'dist')], { stdio: 'pipe', env: cleanEnv({ CF_PAGES: '1', CF_PAGES_BRANCH: 'main', ET_TODAY: today, ET_DATA: join(dir, 'hospitals.json') }) });
    return { ok: true, published: JSON.parse(readFileSync(join(dir, 'dist/data/hospitals.json'))) };
  } catch (e) { return { ok: false, err: String(e.stderr) }; }
  finally { rmSync(dir, { recursive: true, force: true }); }
}

test('a stale, CAPTCHA-blocked posting marked Unconfirmed does not block deploying a correction to another posting', () => {
  const r = prodBuild(scenario(UNCONF), '2026-11-14');
  assert.ok(r.ok, r.err);
  const pub = Object.fromEntries(r.published.entries.map(e => [e.id, e]));
  assert.equal(pub.fixed.posting_type, 'closed');          // the correction is what gets published
  assert.equal(pub.blocked.last_verified, '2026-11-09');    // its real check date is preserved, not advanced
  assert.equal(r.published.dataset_checked, '2026-11-09');  // and the full-check date isn't moved to hide it
});

test('a stale blocked posting can never be counted as confirmed open, and its closing date is not shown', () => {
  const d = scenario(UNCONF);
  const blocked = d.entries[0];
  assert.equal(status(blocked, '2026-11-14').key, 'unconfirmed');
  assert.equal(status({ ...blocked, last_verified: '2026-11-14' }, '2026-11-14').key, 'unconfirmed'); // a fresh date alone never reopens it
  assert.equal(shownDeadline(blocked, '2026-11-14'), null);
  const sum = openSummary(d.entries, '2026-11-14');
  assert.deepEqual({ hospitals: sum.hospitals, listings: sum.listings, unconfirmed: sum.unconfirmed, next: sum.nextDeadline },
    { hospitals: 1, listings: 1, unconfirmed: 1, next: null }); // only 'fresh' counts; the blocked one's Nov 20 date isn't the "next closing date"
  // an open listing that went stale (> 7 days) is also Unconfirmed: not counted, no date shown
  const stale = { ...blockedBase, id: 's', posting_type: 'open_vacancies', positions_listed: 3, last_verified: '2026-11-01' };
  assert.equal(openSummary([stale], '2026-11-14').listings, 0);
  assert.equal(shownDeadline(stale, '2026-11-14'), null);
});

test('flipping a blocked posting back to open without a fresh check fails the production build', () => {
  const r = prodBuild(scenario({ posting_type: 'open_vacancies', positions_listed: 4 }), '2026-11-14');
  assert.equal(r.ok, false);
  assert.match(r.err, /BUILD FAILED: shown as open on a check older than 2 days: blocked \(checked 2026-11-09\)/);
});

test('backstop: a whole dataset older than 7 days fails production even if nothing is shown open', () => {
  const d = scenario(UNCONF);
  const r = prodBuild({ ...d, entries: d.entries.map(e => ({ ...e, last_verified: '2026-11-05' })), dataset_checked: '2026-11-05' }, '2026-11-14');
  assert.equal(r.ok, false);
  assert.match(r.err, /BUILD FAILED: data last checked 2026-11-05 \(9 days ago\)/);
});

test('an Unconfirmed entry must say why', () => {
  const d = scenario({ posting_type: 'unconfirmed' });
  assert.match(validateData(d).join(), /blocked: unconfirmed needs an unconfirmed_reason/);
});

test('data (Dec 3 hand re-check): Michael Garron x3 read by hand and open with their posted counts; 13 entries re-verified', () => {
  const counts = { mgh: 1, 'mgh-help': 4, 'mgh-hro': 2 };
  for (const id of ['mgh', 'mgh-help', 'mgh-hro']) {
    const e = byId[id];
    assert.equal(e.posting_type, 'open_vacancies', id);
    assert.equal(e.positions_listed, counts[id], id);
    assert.equal(e.unconfirmed_reason, undefined, id);          // read by hand on Dec 3, so no longer unconfirmed
    assert.equal(e.deadline, null, id);                         // no closing date shown
    assert.equal(e.pay_text, '$20.60/hr', id);
    assert.match(e.posted_text, /contract ends Mar 31, 2027/, id);
    assert.equal(e.last_verified, '2026-12-03', id);
    assert.match(e.source_url, /^https:\/\/tehn\.njoyn\.com\/.*Jobid=J\d{4}-\d{4}/, id); // direct official link kept
    assert.equal(status(e, '2026-12-03').key, 'open_vacancies', id);
  }
  for (const id of ['southlake', 'shn', 'mackenzie', 'sunnybrook', 'nygh', 'wch', 'humber', 'thp', 'hhs', 'sjhh']) assert.equal(byId[id].last_verified, '2026-12-03', id);
  assert.equal(byId.shn.posting_type, 'closed');                // posting gone before its Nov 30 closing date
  assert.equal(byId.shn.deadline, null);                        // no stale date or calendar file left behind
  assert.equal(byId.nygh.posting_type, 'closed');
  assert.equal(byId.southlake.positions_listed, undefined);
  assert.equal(data.dataset_checked, '2026-12-02');            // the five Dec 2 entries (LHSC, CHEO, SickKids, UHN, Osler) are the oldest
  assert.ok(data.dataset_checked <= data.entries.map(e => e.last_verified).sort()[0]);
  const sum = openSummary(data.entries, '2026-12-03');
  assert.deepEqual(sum, { hospitals: 5, listings: 7, positions: 4, pools: 1, other: 2, unconfirmed: 0, nextDeadline: null });
  assert.equal(byId.wch.posting_type, 'closed');                // expired on its Nov 20 closing date
  assert.equal(byId.wch.deadline, null);
});

test('data (Nov 23 release): HHS is a verified search that found nothing, not an Unconfirmed (blocked) check', () => {
  const e = byId.hhs;
  assert.equal(e.posting_type, 'check_employer');
  assert.equal(e.unconfirmed_reason, undefined);
  assert.match(e.window_text, /searched HHS's official job board for external applicants \(Taleo\) for "extern" on Dec 3 and paged through all 43 listed jobs/);
  assert.equal(e.last_verified, '2026-12-03');
  assert.equal(status(e, '2026-12-03').label, 'No live posting linked');
  // Unconfirmed is reserved for postings we could not read: on Dec 3 every page was read by hand, so none is Unconfirmed
  assert.deepEqual(data.entries.filter(x => status(x, '2026-12-03').key === 'unconfirmed').map(x => x.id), []);
});

test('page units reconcile: sections count listings; 18 listings at 16 hospitals', () => {
  const t = '2026-12-03';
  const g = (n) => data.entries.filter(e => status(e, t).group === n).length;
  const sections = { taking: g(0), notOpenOrNoPosting: g(1) + g(2), unconfirmed: g(3), closed: g(4) };
  assert.deepEqual(sections, { taking: 7, notOpenOrNoPosting: 4, unconfirmed: 0, closed: 7 });
  assert.equal(Object.values(sections).reduce((a, b) => a + b, 0), data.entries.length);
  assert.equal(data.entries.length, 18);
  assert.equal(countHospitals(data.entries), 16); // Michael Garron has 3 listings; the date line names both units
  // Michael Garron has 3 open listings, so open hospitals (5) are fewer than open listings (7)
  assert.deepEqual([openSummary(data.entries, t).hospitals, openSummary(data.entries, t).listings], [5, 7]);
});

test("data (Dec 3): St. Joseph's Hamilton surgical extern closed after its Dec 1 closing date", () => {
  const e = byId.sjhh;
  assert.equal(e.posting_type, 'closed');
  assert.equal(e.positions_listed, undefined);                       // no vacancy count on a closed posting
  assert.equal(e.deadline, null);                                    // no stale date or calendar file left behind
  assert.match(e.window_text, /closed after its listed Dec 1, 2026 closing date/);
  assert.equal(e.last_verified, '2026-12-03');
  assert.equal(status(e, '2026-12-03').key, 'closed');
  assert.equal(data.dataset_checked, '2026-12-02');                  // oldest last_verified: the five Dec 2 entries
  // eligibility as it was posted stays on file
  assert.equal(eligibility(e, P('BSCN', 2)).verdict, 'meets');
  assert.equal(eligibility(e, P('BSCN', 1)).verdict, 'not_met');
  assert.equal(eligibility(e, P('PN', 2, { finalYear: true })).verdict, 'meets');
  assert.equal(eligibility(e, P('PN', 1)).verdict, 'not_met');
});
