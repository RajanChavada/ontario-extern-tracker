import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { status, isIsoDate, countHospitals, hospitalDisplay, buildFeed, displayState } from '../assets/logic.js';
import { feedProblems } from '../scripts/gen-shared.mjs';

const root = new URL('../', import.meta.url).pathname;
const json = (p) => JSON.parse(readFileSync(root + p, 'utf8'));
const data = json('data/hospitals.json');
// The data file as it was on Nov 12, 2026 (open postings with closing dates, two talent pools, two typical
// windows). Field-level checks use this frozen copy, so they keep passing after each data refresh.
const frozen = json('tests/fixtures/watch/hospitals-2026-11-12.json');
const contract = json('shared/contract.json');
const sample = json('shared/fixtures/v31-feed.json');
const OPTS = { freshDays: contract.feed.freshDays, maxApplyHostLength: contract.feed.maxApplyHostLength, siteUrl: contract.brand.siteUrl };
const plusDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const hospitalOf = (feed, p) => feed.hospitals.find((h) => h.id === p.hospital_id);
const posting = (feed, id) => feed.postings.find((p) => p.id === id);

// What the feed status must be for each key status() can return (architecture 5.2). Written out here on purpose:
// the test must not borrow the table it is checking.
const EXPECTED = { open_vacancies: 'open', open_talent_pool: 'open', open_unspecified: 'open', closed: 'closed', check_employer: 'unconfirmed', typical_window: 'unconfirmed', unconfirmed: 'unconfirmed' };

/** For every entry, every build day b in a 12-day window from `start` and every view day v from b to b + 12.
 *  Returns the "posting_type>status key" pairs it saw, so a test can show the window was not an easy one. */
function assertEquivalent(d, start, label) {
  const staleAfter = d.stale_after_days ?? 7;
  const seen = new Set();
  for (let b = 0; b <= 12; b++) {
    const buildDay = plusDays(start, b);
    const feed = buildFeed(d, buildDay, OPTS);
    for (let v = b; v <= b + 12; v++) {
      const viewDay = plusDays(start, v);
      d.entries.forEach((entry, i) => {
        const p = feed.postings[i];
        assert.equal(p.id, entry.id);
        const key = status(entry, viewDay, staleAfter).key;
        assert.equal(displayState(p, hospitalOf(feed, p), viewDay, feed.stale_after_days).status, EXPECTED[key], `${label} ${entry.id}: built ${buildDay}, viewed ${viewDay}`);
        seen.add(`${entry.posting_type}>${key}`);
      });
    }
  }
  return seen;
}

// ---------- (a) one mapping: the frozen feed plus displayState equals status() on the reader's day ----------
test('equivalence: displayState over a feed built on day b gives the status() of view day v, for every real entry', () => {
  assertEquivalent(data, data.dataset_checked, 'data');
});

test('equivalence holds across every change of status: the Nov 12 data, and made-up entries', () => {
  const seen = assertEquivalent(frozen, frozen.dataset_checked, 'nov-12');
  for (const k of ['open_vacancies>open_vacancies', 'open_vacancies>unconfirmed', 'open_unspecified>closed', 'open_unspecified>unconfirmed', 'open_talent_pool>open_talent_pool',
    'open_talent_pool>unconfirmed', 'closed>closed', 'closed>unconfirmed', 'typical_window>typical_window', 'typical_window>unconfirmed', 'check_employer>check_employer', 'unconfirmed>unconfirmed'])
    assert.ok(seen.has(k), `the window should cover ${k}`);

  const D0 = '2026-11-23';
  const base = { hospital: 'Test Hospital', program_name: 'Clinical Extern', region: 'gta', source_url: 'https://jobs.example.org/1', source_kind: 'posting', source_ok: true, last_verified: D0 };
  const entries = [
    { ...base, id: 'vac-closing', posting_type: 'open_vacancies', positions_listed: 3, deadline: plusDays(D0, 4) },
    { ...base, id: 'vac-fresh', posting_type: 'open_vacancies', deadline: plusDays(D0, 9), last_verified: plusDays(D0, 5) },
    { ...base, id: 'vac-closing-today', posting_type: 'open_vacancies', deadline: D0 },
    { ...base, id: 'vac-already-closed', posting_type: 'open_vacancies', deadline: plusDays(D0, -1) },
    { ...base, id: 'pool-dated', posting_type: 'open_talent_pool', deadline: plusDays(D0, 6), last_verified: plusDays(D0, 3) },
    { ...base, id: 'pool', hospital: 'Other Hospital', posting_type: 'open_talent_pool' },
    { ...base, id: 'unstated', posting_type: 'open_unspecified', last_verified: plusDays(D0, 10) },
    { ...base, id: 'closed', posting_type: 'closed' },
    { ...base, id: 'window', posting_type: 'typical_window', source_kind: 'program_page' },
    { ...base, id: 'none-linked', posting_type: 'check_employer', source_kind: 'careers_home' },
    { ...base, id: 'blocked', posting_type: 'unconfirmed', unconfirmed_reason: 'Blocked.' },
    { ...base, id: 'link-down', posting_type: 'open_vacancies', source_ok: false, deadline: plusDays(D0, 4) },
    { ...base, id: 'http', posting_type: 'open_vacancies', source_url: 'http://jobs.example.org/1', deadline: plusDays(D0, 4) },
    { ...base, id: 'no-link', posting_type: 'open_vacancies', source_url: '' },
    { ...base, id: 'bad-date', posting_type: 'open_vacancies', last_verified: 'yesterday' },
    { ...base, id: 'not-a-posting', posting_type: 'open_vacancies', source_kind: 'program_page' },
    { ...base, id: 'made-up-type', posting_type: 'made_up' },
  ];
  const made = assertEquivalent({ stale_after_days: 7, entries }, D0, 'made-up');
  for (const k of ['open_vacancies>closed', 'open_talent_pool>closed', 'open_vacancies>unconfirmed', 'made_up>unconfirmed']) assert.ok(made.has(k), `the made-up entries should cover ${k}`);
  assertEquivalent({ entries: entries.slice(0, 8) }, D0, 'no stale_after_days');
});

// ---------- (b) (c) (d) the honesty rules the feed carries ----------
test('a typical window never carries a date and is never open, on any build day or view day', () => {
  const windows = [...frozen.entries, ...data.entries].filter((e) => e.posting_type === 'typical_window').map((e, i) => ({ ...e, id: `w${i}` }));
  assert.ok(windows.length >= 2);
  const start = '2026-11-12';
  const dated = { ...windows[0], id: 'window-dated', last_verified: start, deadline: plusDays(start, 30) }; // even if the data had a date on it
  const d = { stale_after_days: 7, entries: [...windows, dated] };
  for (let b = 0; b <= 12; b++) {
    const feed = buildFeed(d, plusDays(start, b), OPTS);
    for (const p of feed.postings) {
      assert.deepEqual([p.closes_on, p.status, p.type, p.apply_url], [null, 'unconfirmed', 'unstated', null], `${p.id} built day ${b}`);
      for (let v = b; v <= b + 12; v++) {
        const s = displayState(p, hospitalOf(feed, p), plusDays(start, v), feed.stale_after_days);
        assert.deepEqual([s.status, s.daysLeft, s.showTimeNotStated], ['unconfirmed', null, false], `${p.id} built day ${b}, viewed day ${v}`);
      }
    }
  }
});

test('a talent pool is type talent_pool, and stays one when it is closed or unconfirmed', () => {
  const feed = buildFeed(frozen, '2026-11-12', OPTS);
  assert.deepEqual(['type', 'status', 'closes_on'].map((k) => posting(feed, 'shn')[k]), ['talent_pool', 'open', '2026-11-30']);
  assert.deepEqual(['type', 'status', 'closes_on'].map((k) => posting(feed, 'mackenzie')[k]), ['talent_pool', 'open', null]);
  const pool = { ...frozen.entries.find((e) => e.id === 'shn'), last_verified: '2026-11-28' };
  assert.deepEqual(['type', 'status', 'closes_on'].map((k) => buildFeed({ entries: [pool] }, '2026-11-30', OPTS).postings[0][k]), ['talent_pool', 'open', '2026-11-30']);
  assert.deepEqual(['type', 'status', 'closes_on'].map((k) => buildFeed({ entries: [pool] }, '2026-12-01', OPTS).postings[0][k]), ['talent_pool', 'closed', '2026-11-30']);
  assert.deepEqual(['type', 'status', 'closes_on'].map((k) => buildFeed({ entries: [pool] }, '2026-12-06', OPTS).postings[0][k]), ['talent_pool', 'unconfirmed', null]);
  // every entry, real and frozen, on its own check day: the type follows posting_type and nothing else
  for (const d of [data, frozen]) for (const e of d.entries) {
    const p = buildFeed({ ...d, entries: [e] }, e.last_verified, OPTS).postings[0];
    assert.equal(p.type, { open_vacancies: 'vacancy', open_talent_pool: 'talent_pool' }[e.posting_type] || 'unstated', e.id);
  }
});

test('no JobPosting structured data in any feed', () => {
  for (let b = 0; b <= 12; b++) assert.doesNotMatch(JSON.stringify(buildFeed(data, plusDays(data.dataset_checked, b), OPTS)), /JobPosting/);
  for (const f of ['shared/generated/postings.json', 'shared/fixtures/v31-feed.json', 'shared/fixtures/feed-rules.json']) assert.doesNotMatch(readFileSync(root + f, 'utf8'), /JobPosting/, f);
});

// ---------- the feed's shape and fields ----------
test('hospitalDisplay: id is a slug of the name, monogram is the capital letters, 3 at most', () => {
  assert.deepEqual(hospitalDisplay('Humber River Health'), { id: 'humber-river-health', short_name: 'Humber River Health', initials: 'HRH' });
  assert.deepEqual(hospitalDisplay('Mackenzie Health'), { id: 'mackenzie-health', short_name: 'Mackenzie Health', initials: 'MH' });
  assert.deepEqual(hospitalDisplay('Sunnybrook Health Sciences Centre'), { id: 'sunnybrook-health-sciences-centre', short_name: 'Sunnybrook', initials: 'SB' });
  assert.deepEqual(hospitalDisplay('UHN (Toronto General / Toronto Western)'), { id: 'uhn-toronto-general-toronto-western', short_name: 'UHN', initials: 'UHN' });
  assert.deepEqual(hospitalDisplay("St. Joseph's Healthcare Hamilton"), { id: 'st-josephs-healthcare-hamilton', short_name: "St. Joseph's Healthcare Hamilton", initials: 'SJH' });
  assert.deepEqual(hospitalDisplay('SickKids'), { id: 'sickkids', short_name: 'SickKids', initials: 'SK' });
  assert.deepEqual(hospitalDisplay('lowercase name'), { id: 'lowercase-name', short_name: 'lowercase name', initials: 'L' });
  const all = [...new Set(data.entries.map((e) => e.hospital))].map(hospitalDisplay);
  assert.equal(new Set(all.map((h) => h.id)).size, countHospitals(data.entries), 'ids are unique');
  for (const h of all) assert.match(h.initials, /^[A-Z]{1,3}$/, h.id);
});

test('buildFeed: every field has the documented type, on every build day', () => {
  for (const d of [data, frozen]) for (let b = 0; b <= 12; b++) assert.deepEqual(feedProblems(buildFeed(d, plusDays(d.dataset_checked, b), OPTS)), [], `day ${b}`);
  const feed = buildFeed(data, data.dataset_checked, OPTS);
  assert.deepEqual(Object.keys(feed), ['schema', 'generated_at', 'as_of', 'oldest_check', 'stale_after_days', 'hospitals', 'postings']);
  assert.deepEqual([feed.schema, feed.as_of, feed.oldest_check, feed.stale_after_days], [1, data.dataset_checked, data.entries.map((e) => e.last_verified).sort()[0], data.stale_after_days]);
  assert.deepEqual(feed.postings.map((p) => p.id), data.entries.map((e) => e.id));
  assert.equal(feed.hospitals.length, countHospitals(data.entries));
  for (const h of feed.hospitals) assert.equal(feed.postings.filter((p) => p.hospital_id === h.id).length, data.entries.filter((e) => e.hospital === h.name).length, h.name);
  assert.equal(buildFeed(data, data.dataset_checked, { ...OPTS, sample: true }).sample, true);
  assert.equal('sample' in feed, false);
  // the shape check itself notices a wrong field
  assert.match(feedProblems({ ...feed, postings: [{ ...feed.postings[0], status: 'unconfirmed', closes_on: '2026-12-01' }] }).join(), /unconfirmed posting never carries a closing date/);
  assert.match(feedProblems({ ...feed, postings: [{ ...feed.postings[0], hospital_id: 'nope' }] }).join(), /hospital_id nope is not in hospitals/);
  assert.match(feedProblems({ ...feed, postings: [{ ...feed.postings[0], extra: 1 }] }).join(), /keys must be exactly/);
  assert.match(feedProblems({ ...feed, hospitals: [{ ...feed.hospitals[0], last_checked: '7:42 a.m.' }, ...feed.hospitals.slice(1)] }).join(), /last_checked and fresh_until must be a date/);
});

test('buildFeed: dates stay dates, and no time of day is made up', () => {
  const feed = buildFeed(data, data.dataset_checked, OPTS);
  assert.equal(feed.generated_at, `${data.dataset_checked}T00:00:00Z`); // the default; the site build passes the real time
  assert.equal(buildFeed(data, data.dataset_checked, { ...OPTS, generatedAt: '2026-12-02T12:00:00Z' }).generated_at, '2026-12-02T12:00:00Z');
  for (const p of feed.postings) {
    const e = data.entries.find((x) => x.id === p.id);
    assert.equal(p.last_checked, e.last_verified, p.id);
    assert.equal(p.fresh_until, plusDays(e.last_verified, contract.feed.freshDays), p.id);
    assert.ok(isIsoDate(p.last_checked) && isIsoDate(p.fresh_until), p.id);
    assert.deepEqual([p.closes_at, p.first_seen, p.unit, p.check_method], [null, null, null, 'manual'], p.id);
  }
  for (const h of feed.hospitals) {
    const checks = data.entries.filter((e) => e.hospital === h.name).map((e) => e.last_verified).sort();
    assert.deepEqual([h.last_checked, h.fresh_until], [checks[0], plusDays(checks[0], contract.feed.freshDays)], h.id);
  }
  // a hospital's check is the oldest among its postings
  const e = frozen.entries[0];
  const two = buildFeed({ entries: [{ ...e, id: 'a', last_verified: '2026-11-28' }, { ...e, id: 'b', last_verified: '2026-11-25' }] }, '2026-11-28', OPTS);
  assert.deepEqual([two.hospitals.length, two.hospitals[0].last_checked, two.hospitals[0].fresh_until, two.postings[0].fresh_until], [1, '2026-11-25', '2026-11-27', '2026-11-30']);
});

test('buildFeed: apply link only for a posting, host only when short enough, links, open_to, positions, note', () => {
  const feed = buildFeed(frozen, '2026-11-12', OPTS);
  for (const p of feed.postings) {
    const e = frozen.entries.find((x) => x.id === p.id);
    assert.equal(p.apply_url, e.source_kind === 'posting' ? e.source_url : null, p.id);
    assert.equal(p.source_url, e.source_url, p.id);
    assert.equal(p.url, `https://ontarioexterns.ca/p/${e.id}`);
    if (p.apply_host !== null) assert.ok(p.apply_host.length <= contract.feed.maxApplyHostLength && !p.apply_host.startsWith('www.'), p.id);
  }
  assert.equal(posting(feed, 'sunnybrook').apply_host, 'sunnybrook.talcura.com');
  assert.equal(posting(feed, 'mackenzie').apply_host, null); // 36 characters: too long to print on a button
  assert.equal(posting(feed, 'lhsc').apply_host, null);      // a program page is not an apply link
  const one = (entry, opts = OPTS) => buildFeed({ entries: [entry] }, '2026-11-12', opts).postings[0];
  assert.equal(one({ ...frozen.entries[0], source_url: 'https://www.sunnybrook.ca/careers/1' }).apply_host, 'sunnybrook.ca');
  assert.equal(one({ ...frozen.entries[0], source_url: 'https://sunnybrook.ca/careers/1' }, { ...OPTS, maxApplyHostLength: 10 }).apply_host, null);
  const humber = frozen.entries.find((e) => e.id === 'humber');
  assert.equal(humber.postings.length, 10);
  assert.deepEqual(posting(feed, 'humber').links, humber.postings.map((q) => ({ label: q.label, url: q.url })));
  assert.deepEqual(posting(feed, 'sunnybrook').links, []);
  assert.equal(posting(feed, 'southlake').open_to, 'BScN years 2 to 4, PN final year only');
  assert.equal(posting(feed, 'cheo').open_to, 'BScN years 3 to 4 or final year, PN year 2 or final year');
  assert.equal(posting(feed, 'mackenzie').open_to, 'BScN entering years 2 to 4, PN entering final year only');
  assert.equal(posting(feed, 'sickkids').open_to, 'BScN (Must be at least halfway through your program)');
  assert.equal(posting(feed, 'osler').open_to, null); // criteria not listed: nothing is guessed
  assert.deepEqual([posting(feed, 'southlake').positions, posting(feed, 'southlake').note], [40, '40 positions listed on the posting.']);
  assert.equal(posting(feed, 'humber').positions, null); // no count is stated, so none is invented
  assert.match(posting(feed, 'cheo').note, /typical window, not a guaranteed opening/);
  assert.match(posting(feed, 'shn').note, /not a specific vacant position/);
  assert.equal(posting(feed, 'southlake').pay_text, '$21.80/hr');
  // once a listing is stale it shows no date, no count, and no note with a day count that would go out of date
  const late = posting(buildFeed(frozen, '2026-11-19', OPTS), 'southlake');
  assert.deepEqual([late.status, late.type, late.closes_on, late.positions, late.note], ['unconfirmed', 'vacancy', null, null, null]);
  // a posting that closed keeps its date
  const shut = posting(buildFeed(frozen, '2026-11-17', OPTS), 'nygh');
  assert.deepEqual([shut.status, shut.closes_on], ['closed', '2026-11-16']);
  assert.match(shut.note, /^Closing date \(.*Nov 16, 2026\) has passed\.$/);
  // made-up entries without short, postings or eligibility still build
  const bare = buildFeed({ entries: [{ id: 'x', hospital: 'H', program_name: 'P', region: 'gta', posting_type: 'closed', source_url: 'https://example.org/', last_verified: '2026-11-12' }] }, '2026-11-12').postings[0];
  assert.deepEqual([bare.open_to, bare.links, bare.location, bare.pay_text, bare.apply_url, bare.url], [null, [], null, null, null, '/p/x']);
});

// ---------- (e) display rules on the reader's day ----------
test('displayState on the v3.1 sample feed gives the numbers in the mock-ups', () => {
  assert.deepEqual(feedProblems(sample), []);
  assert.deepEqual([sample.sample, sample.as_of], [true, '2026-12-02']);
  const at = (id, today = sample.as_of) => displayState(posting(sample, id), hospitalOf(sample, posting(sample, id)), today, sample.stale_after_days);
  assert.deepEqual(at('humber-surgery'), { status: 'open', stale: false, daysLeft: 2, showTimeNotStated: true });        // "2 DAYS LEFT", "Time not stated"
  assert.deepEqual(at('hhs-paediatrics'), { status: 'open', stale: false, daysLeft: 7, showTimeNotStated: true });       // "7 DAYS LEFT"
  assert.deepEqual(at('sunnybrook'), { status: 'open', stale: false, daysLeft: 10, showTimeNotStated: true });           // "10 days left"
  assert.deepEqual(at('mackenzie-emergency'), { status: 'open', stale: false, daysLeft: 17, showTimeNotStated: false }); // "11:59 p.m. ET" is stated
  assert.deepEqual(at('thp-talent-pool'), { status: 'open', stale: false, daysLeft: null, showTimeNotStated: false });   // "no closing date"
  assert.deepEqual(at('sunnybrook-critical-care'), { status: 'closed', stale: false, daysLeft: null, showTimeNotStated: false });
  // the sample ids line up with what the real feed would use for the same hospitals
  for (const h of sample.hospitals) assert.deepEqual({ id: h.id, initials: h.initials }, { id: hospitalDisplay(h.name).id, initials: hospitalDisplay(h.name).initials }, h.name);
  assert.equal(sample.hospitals.find((h) => h.name.startsWith('Sunnybrook')).short_name, hospitalDisplay('Sunnybrook Health Sciences Centre').short_name);
  assert.ok(sample.postings.every((p) => p.last_checked === '2026-12-02T07:42:00-05:00' && p.fresh_until === '2026-12-04T07:42:00-05:00' && p.check_method === 'auto'));
});

test('displayState: stale hides day counts; closing day is still open; the day after is closed', () => {
  const p = posting(sample, 'humber-surgery'); const h = hospitalOf(sample, p); // closes Dec 4, fresh until Dec 4
  assert.deepEqual(displayState(p, h, '2026-12-04', 7), { status: 'open', stale: false, daysLeft: 0, showTimeNotStated: true });
  assert.deepEqual(displayState(p, h, '2026-12-05', 7), { status: 'closed', stale: true, daysLeft: null, showTimeNotStated: false });
  const q = posting(sample, 'hhs-paediatrics'); const hq = hospitalOf(sample, q); // closes Dec 9, checked Dec 2
  assert.deepEqual(displayState(q, hq, '2026-12-05', 7), { status: 'open', stale: true, daysLeft: null, showTimeNotStated: true });
  assert.deepEqual(displayState(q, hq, '2026-12-09', 7), { status: 'open', stale: true, daysLeft: null, showTimeNotStated: true });
  assert.equal(displayState(q, hq, '2026-12-10', 7).status, 'unconfirmed'); // 8 days: unconfirmed comes before closed
  assert.equal(displayState(q, hq, '2026-12-05', 2).status, 'unconfirmed'); // the limit is the argument
  assert.equal(displayState(q, hq, '2026-12-09').status, 'open');           // and defaults to 7
  // staleness comes from the hospital, whose check can be older than this posting's
  assert.equal(displayState(q, { ...hq, fresh_until: '2026-12-02' }, '2026-12-03', 7).stale, true);
  assert.equal(displayState(q, null, '2026-12-04', 7).stale, false);        // no hospital given: the posting's own stamp
  assert.equal(displayState({ ...q, source_url: 'http://example.org/job' }, hq, '2026-12-02', 7).status, 'unconfirmed');
  assert.equal(displayState({ ...q, status: 'unconfirmed', closes_on: null }, hq, '2026-12-02', 7).status, 'unconfirmed');
});

test('displayState accepts a date or a datetime with a zone, and trusts nothing else', () => {
  const p = posting(sample, 'sunnybrook'); const h = hospitalOf(sample, p);
  const withStamps = (last_checked, fresh_until, today) => displayState({ ...p, last_checked, fresh_until }, { ...h, last_checked, fresh_until }, today, 7);
  // the last two pairs are 10:30 p.m. and 11:59 p.m. on Dec 2 in Ontario: days count from the Ontario date
  for (const [checked, until] of [['2026-12-02', '2026-12-04'], ['2026-12-02T07:42:00-05:00', '2026-12-04T07:42:00-05:00'], ['2026-12-02T12:42:00Z', '2026-12-04T12:42:00Z'], ['2026-12-03T03:30:00Z', '2026-12-05T03:30:00Z'], ['2026-12-02T23:59:59.500-05:00', '2026-12-04T23:59-05:00']]) {
    assert.deepEqual(withStamps(checked, until, '2026-12-04'), { status: 'open', stale: false, daysLeft: 8, showTimeNotStated: true }, checked);
    assert.equal(withStamps(checked, until, '2026-12-05').stale, true, until);
    assert.equal(withStamps(checked, until, '2026-12-09').status, 'open', checked);
    assert.equal(withStamps(checked, until, '2026-12-10').status, 'unconfirmed', checked);
  }
  for (const bad of ['', 'yesterday', '2026-12-02T07:42:00', '2026-13-40', null, undefined, 20261202]) {
    assert.deepEqual(withStamps(bad, bad, '2026-12-02'), { status: 'unconfirmed', stale: true, daysLeft: null, showTimeNotStated: false }, String(bad));
  }
});

// ---------- the cases the iOS tests run too ----------
test('shared/fixtures/feed-rules.json: every case holds, and the hand-picked edges are all there', () => {
  const fx = json('shared/fixtures/feed-rules.json');
  assert.equal(fx.staleAfterDays, 7);
  assert.ok(fx.cases.length >= 30, `${fx.cases.length} cases`);
  assert.equal(new Set(fx.cases.map((c) => c.name)).size, fx.cases.length);
  for (const c of fx.cases) {
    assert.deepEqual(Object.keys(c), ['name', 'today', 'posting', 'hospital', 'expect']);
    assert.deepEqual(displayState(c.posting, c.hospital, c.today, fx.staleAfterDays), c.expect, c.name);
  }
  // every real posting is in it
  for (const e of data.entries) assert.ok(fx.cases.some((c) => c.posting.id === e.id && c.today === e.last_verified), e.id);
  // the hand-picked edges, which come from the sample feed and so do not move when the data does
  const some = (label, f) => assert.ok(fx.cases.some((c) => c.name.startsWith('sample ') && f(c)), `needs a case: ${label}`);
  const age = (c) => Math.round((Date.parse(c.today) - Date.parse(c.posting.last_checked.slice(0, 10))) / 86400000);
  some('on the closing date', (c) => c.today === c.posting.closes_on && c.expect.status === 'open' && c.expect.daysLeft === 0);
  some('the day after the closing date', (c) => c.posting.closes_on && c.today === plusDays(c.posting.closes_on, 1) && c.expect.status === 'closed');
  some('7 days after the check, open', (c) => age(c) === 7 && c.expect.status === 'open');
  some('8 days after the check, unconfirmed', (c) => age(c) === 8 && c.posting.status === 'open' && c.expect.status === 'unconfirmed');
  some('2 days after the check, fresh', (c) => age(c) === 2 && c.expect.stale === false && c.expect.daysLeft !== null);
  some('3 days after the check, stale', (c) => age(c) === 3 && c.expect.stale === true && c.expect.status === 'open' && c.expect.daysLeft === null);
  some('talent pool', (c) => c.posting.type === 'talent_pool' && c.expect.status === 'open' && c.expect.daysLeft === null);
  some('typical window', (c) => c.name.includes('typical window') && c.posting.type === 'unstated' && c.posting.closes_on === null && c.expect.status === 'unconfirmed');
  some('source not https', (c) => !c.posting.source_url.startsWith('https://') && c.expect.status === 'unconfirmed');
  some('datetime last_checked', (c) => c.posting.last_checked.includes('T'));
  some('date-only last_checked', (c) => !c.posting.last_checked.includes('T'));
  some('closes_at present', (c) => c.posting.closes_at !== null && c.expect.status === 'open' && c.expect.showTimeNotStated === false);
  some('time not stated', (c) => c.expect.showTimeNotStated === true);
  for (const s of ['open', 'unconfirmed', 'closed']) some(`status ${s}`, (c) => c.expect.status === s);
});
