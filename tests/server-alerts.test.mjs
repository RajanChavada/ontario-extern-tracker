// Daily alerts (ROUNDUP_DAILY) and following a hospital (FOLLOW_HOSPITAL), audit rows F15, F59 and F60.
// Both flags are off in production. The first test proves that, with them off, signup and the roundup produce
// byte for byte what they produced before either feature existed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { contract } from '../server/contract.js';
import { HOSPITAL_IDS } from '../server/domain/follow.js';
import { createFakeMailer } from '../server/ports/mailer.js';
import { runAlerts, runRoundup, scheduled } from '../workers/roundup/index.js';
import { fakeD1 } from './helpers/fakeD1.mjs';
import { captureLogs, createHarness, serverTest, SITE_URL, START, TEST_MAILING_ADDRESS } from './helpers/harness.mjs';

const DAY = 86400;
const WEEK = 7 * DAY;
const posting = (id, extra) => ({ id, hospital_id: 'h-1', title: `Extern ${id}`, type: 'vacancy', status: 'open', closes_on: null, url: `${SITE_URL}/p/${id}`, ...extra });
const FEED = {
  schema: 1,
  hospitals: [{ id: 'h-1', name: 'First Health' }, { id: 'h-2', name: 'Pool Health' }],
  postings: [
    posting('vac', { closes_on: '2027-02-01' }),
    posting('pool', { hospital_id: 'h-2', type: 'talent_pool' }),
    posting('shut', { status: 'closed' }),
    posting('maybe', { status: 'unconfirmed', type: 'unstated' }),
  ],
};

/** A harness whose secret and random bytes are fixed, so two runs of the same steps give the same bytes. */
async function fixedHarness(env = {}) {
  const h = await createHarness({ env: { AUTH_SECRET: 'f'.repeat(64), ...env } });
  let n = 0;
  h.ports.random = { bytes: (size) => { n++; return Uint8Array.from({ length: size }, (_, i) => (n * 31 + i) & 255); } };
  return h;
}

/** Signs `email` up through the real route and, unless `confirm` is false, clicks the emailed link. */
async function join(h, email, { confirm = true, consentVersion = contract.email.consentVersion, surface = 'web-home', follow } = {}) {
  const reply = await h.call('POST', '/api/signup', { body: { email, surface, consentVersion, ...(follow !== undefined && { follow }) }, ip: h.nextIp() });
  if (confirm && reply.status === 200) {
    const mail = h.mailer.messages.findLast((m) => m.to === email && m.template === 'confirm-signup');
    await h.call('POST', '/api/signup/confirm', { body: { token: new URL(mail.data.confirmUrl).searchParams.get('t') } });
  }
  return reply;
}

function fire(h, mailer, { feed = FEED, now = START, ...rest } = {}) {
  return runRoundup({
    store: h.store, mailer, now, siteUrl: SITE_URL, authSecret: h.env.AUTH_SECRET, maxSends: 40,
    fetch: async () => Response.json(feed), sleep: async () => {}, ...rest,
  });
}

/** Everything the list touches, end to end: replies, rows, every email and every run result. */
async function listStory({ env = {}, follow, roundup = {} } = {}) {
  const h = await fixedHarness(env);
  const replies = [];
  for (const email of ['a@example.test', 'b@example.test']) replies.push((await join(h, email, { follow })).status);
  replies.push((await join(h, 'p@example.test', { confirm: false, follow })).status);
  replies.push((await join(h, 'u@example.test', { follow })).status);
  const uMail = h.mailer.messages.findLast((m) => m.to === 'u@example.test');
  replies.push((await h.call('POST', '/api/unsubscribe', { body: { token: new URL(uMail.data.unsubscribeUrl).searchParams.get('t') } })).status);

  const mailer = createFakeMailer({ mailingAddress: TEST_MAILING_ADDRESS });
  const runs = [];
  runs.push(await fire(h, mailer, roundup));
  runs.push(await fire(h, mailer, { now: START + 900, ...roundup }));
  runs.push(await fire(h, mailer, { now: START + WEEK, ...roundup }));
  const feed = { ...FEED, postings: [...FEED.postings, posting('fresh', { hospital_id: 'h-2' }), { ...FEED.postings[3], status: 'open' }] };
  runs.push(await fire(h, mailer, { now: START + 2 * WEEK, feed, ...roundup }));
  const tables = {};
  for (const [table, order] of [['subscribers', 'email'], ['consent_records', 'email, granted_at'], ['roundup_runs', 'run_key'], ['roundup_sends', 'run_key, email']]) {
    tables[table] = await h.store.all(`SELECT * FROM ${table} ORDER BY ${order}`);
  }
  return { replies, listMail: h.mailer.messages, runs, roundupMail: mailer.messages, tables };
}
const digest = (story) => createHash('sha256').update(JSON.stringify(story)).digest('hex');

// sha256 of listStory() with no flags. Updated 4 Dec 2026 after the street address was removed from pages
// and email footers dropped the mailing address line. If a change to the list is meant, take the new value from the failure message.
const FLAGS_OFF = '312407735944ee5dea44b0a99d4268117c43cf6d4dfa48387622e4c97ba220c2';

serverTest('flags off: signup, consent records and the roundup are byte for byte what they were before the flags', async () => {
  const today = await listStory();
  assert.equal(today.roundupMail.length, 4, 'two confirmed subscribers, two weeks with news');
  assert.equal(digest(today), FLAGS_OFF, `flags-off output changed: ${digest(today)}`);
  // Off means off: the flags at "0" and a `follow` in every signup change nothing.
  const off = await listStory({ env: { ROUNDUP_DAILY: '0', FOLLOW_HOSPITAL: '0' }, follow: 'sickkids', roundup: { follow: false } });
  assert.equal(digest(off), FLAGS_OFF);
  // With the flag off, even a `follow` that names no hospital is ignored, and the daily consent text is refused.
  const h = await createHarness();
  assert.equal((await join(h, 'x@example.test', { follow: 'no-such-hospital' })).status, 200);
  assert.equal((await join(h, 'y@example.test', { consentVersion: contract.email.consentVersionDaily })).status, 400);
  assert.equal(await h.count('follows'), 0);
});

test('the shipped config keeps both flags off and the Tuesday schedule', () => {
  const toml = readFileSync(new URL('../workers/roundup/wrangler.toml', import.meta.url), 'utf8');
  assert.match(toml, /^crons = \["\*\/15 14-17 \* \* TUE"\]$/m);
  assert.match(toml, /^ROUNDUP_DAILY = "0"$/m);
  assert.match(toml, /^FOLLOW_HOSPITAL = "0"$/m);
});

/** Every list email: who sent it, why, how to reach us, and a working unsubscribe. No mailing address. */
function assertCasl(m) {
  for (const piece of [`Sent by ${contract.brand.sender}`, 'You are getting this because', `Contact: ${contract.brand.contactEmail}`, `Unsubscribe:\n${m.data.unsubscribeUrl}`]) {
    assert.ok(m.text.includes(piece), `${m.template} to ${m.to} lacks "${piece}"`);
  }
  assert.ok(!m.text.includes('Mailing address:') && !m.text.includes(TEST_MAILING_ADDRESS), `${m.template} must not include a mailing address`);
  assert.equal(m.headers['List-Unsubscribe'], `<${m.data.oneClickUrl}>`);
}

// ---------------------------------------------------------------- daily alerts (F15, F59), ROUNDUP_DAILY=1

const DAILY = contract.email.consentVersionDaily;
const alerts = (h, mailer, { feed = FEED, now = START } = {}) => runAlerts({
  store: h.store, mailer, now, siteUrl: SITE_URL, authSecret: h.env.AUTH_SECRET, maxSends: 40, fetch: async () => Response.json(feed), sleep: async () => {},
});
const inbox = (mailer, to) => mailer.messages.filter((m) => m.to === to).map((m) => m.data.postings.map((p) => p.id));

serverTest('daily on: a signup may agree to daily alerts, and its record, confirmation and welcome say so', async () => {
  const h = await createHarness({ env: { ROUNDUP_DAILY: '1' } });
  assert.equal((await join(h, 'd@example.test', { consentVersion: DAILY })).status, 200);
  assert.equal((await join(h, 'w@example.test')).status, 200, 'the weekly text (the iPhone app, a cached page) still works');
  const records = await h.store.all('SELECT email, text_version, text_shown FROM consent_records ORDER BY email');
  assert.deepEqual(records, [
    { email: 'd@example.test', text_version: DAILY, text_shown: contract.email.consentTextDaily },
    { email: 'w@example.test', text_version: contract.email.consentVersion, text_shown: contract.email.consentText },
  ]);
  const mail = (to, template) => h.mailer.messages.find((m) => m.to === to && m.template === template);
  assert.ok(mail('d@example.test', 'confirm-signup').text.includes(contract.email.consentTextDaily));
  assert.ok(mail('d@example.test', 'welcome').text.includes('At most one email a day.'));
  assert.ok(mail('w@example.test', 'confirm-signup').text.includes(contract.email.consentText));
  assert.ok(mail('w@example.test', 'welcome').text.includes('About once a week in hiring season'));
  for (const m of h.mailer.messages) assertCasl(m);
});

serverTest('daily on: a daily reader gets one email on each day with news and none on a quiet day; a weekly reader still gets Tuesdays only', async () => {
  const h = await createHarness({ env: { ROUNDUP_DAILY: '1' } });
  await join(h, 'd@example.test', { consentVersion: DAILY });
  await join(h, 'w@example.test');
  const mailer = createFakeMailer({ mailingAddress: TEST_MAILING_ADDRESS });
  const at = []; // [day, recipient] for every email, to check "at most one a day"
  const day = async (offset, feed = FEED, firings = [0, 900, 3 * 3600]) => {
    for (const later of firings) {
      const before = mailer.messages.length;
      await alerts(h, mailer, { feed, now: START + offset * DAY + later });
      for (const m of mailer.messages.slice(before)) at.push(`${offset} ${m.to}`);
    }
  };
  await day(0); // Friday
  assert.deepEqual(inbox(mailer, 'd@example.test'), [['vac', 'pool']]);
  assert.deepEqual(inbox(mailer, 'w@example.test'), [], 'not a Tuesday');
  await day(1); // Saturday, nothing new
  assert.equal(mailer.messages.length, 1, 'a quiet day sends nothing');
  const sunday = { ...FEED, postings: [...FEED.postings, posting('sun')] };
  await day(2, sunday);
  const tuesday = { ...sunday, postings: [...sunday.postings, posting('tue', { hospital_id: 'h-2' })] };
  await day(4, tuesday);
  assert.deepEqual(inbox(mailer, 'd@example.test'), [['vac', 'pool'], ['sun'], ['tue']], 'each posting once, on the day it appeared');
  assert.deepEqual(inbox(mailer, 'w@example.test'), [['vac', 'pool', 'sun', 'tue']], "Tuesday's weekly email has the whole week");
  await day(5, tuesday);
  assert.equal(mailer.messages.length, 4);
  assert.equal(new Set(at).size, at.length, 'at most one email per reader per day');
  for (const m of mailer.messages) assertCasl(m);
  assert.deepEqual((await h.store.all('SELECT run_key, status FROM roundup_runs ORDER BY run_key')).map((r) => `${r.run_key} ${r.status}`), [
    '2027-01-18 done', 'day-2027-01-15 done', 'day-2027-01-16 skipped', 'day-2027-01-17 done', 'day-2027-01-19 done', 'day-2027-01-20 skipped',
  ]);
});

serverTest('daily on: the cron runs the day and, on Tuesday, the week, and logs counts only', async () => {
  const h = await createHarness({ env: { ROUNDUP_DAILY: '1' } });
  await join(h, 'd@example.test', { consentVersion: DAILY });
  await join(h, 'w@example.test');
  const realFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/feed/v1/postings.json')) return Response.json(FEED);
    sent.push(JSON.parse(init.body).to);
    return new Response('{"id":"fake"}', { status: 200 });
  };
  const env = { DB: fakeD1(h.store.db), SITE_URL, AUTH_SECRET: h.env.AUTH_SECRET, RESEND_API_KEY: 're_' + 'x'.repeat(12), MAILING_ADDRESS: '1 Example St, Brampton ON', ROUNDUP_DAILY: '1' };
  try {
    const tuesday = await captureLogs(() => scheduled({ scheduledTime: (START + 4 * DAY) * 1000 }, env));
    assert.deepEqual(tuesday.slice(1), ['roundup runKey=day-2027-01-19 status=done sent=1 failed=0', 'roundup runKey=2027-01-18 status=done sent=1 failed=0']);
    assert.deepEqual(sent.sort(), ['d@example.test', 'w@example.test']);
    const wednesday = await captureLogs(() => scheduled({ scheduledTime: (START + 5 * DAY) * 1000 }, env));
    assert.deepEqual(wednesday.slice(1), ['roundup runKey=day-2027-01-20 status=skipped sent=0 failed=0']);
    assert.ok(![...tuesday, ...wednesday].join('\n').includes('@'), 'no address in the log');
  } finally {
    globalThis.fetch = realFetch;
  }
});

// ---------------------------------------------------------------- follow a hospital (F60), FOLLOW_HOSPITAL=1

test('the server knows exactly the hospitals in the feed', () => {
  const feed = JSON.parse(readFileSync(new URL('../shared/generated/postings.json', import.meta.url), 'utf8'));
  assert.deepEqual([...HOSPITAL_IDS].sort(), feed.hospitals.map((x) => x.id).sort(), 'update HOSPITAL_IDS in server/domain/follow.js to match the feed');
});

const follows = (h) => h.store.all('SELECT email, hospital_id FROM follows ORDER BY email, hospital_id');

serverTest('follow on: a signup stores a known hospital, refuses an unknown one, and a confirmed address cannot be given a follow', async () => {
  const h = await createHarness({ env: { FOLLOW_HOSPITAL: '1' } });
  assert.equal((await join(h, 'a@example.test', { follow: 'sickkids' })).status, 200);
  assert.equal((await join(h, 'n@example.test', { confirm: false })).status, 200, 'follow is optional');
  for (const follow of ['no-such-hospital', 42, { id: 'sickkids' }]) {
    const reply = await join(h, 'bad@example.test', { follow });
    assert.equal(reply.status, 400, JSON.stringify(follow));
    assert.deepEqual(reply.body, { error: 'bad_request' });
  }
  assert.equal((await h.store.first("SELECT COUNT(*) AS n FROM subscribers WHERE email = 'bad@example.test'")).n, 0, 'a bad follow stores nothing at all');
  // Someone else typing a confirmed address on another posting page adds nothing to it.
  assert.equal((await join(h, 'a@example.test', { follow: 'cheo', confirm: false })).status, 200);
  assert.deepEqual(await follows(h), [{ email: 'a@example.test', hospital_id: 'sickkids' }]);
});

serverTest('follow on: unsubscribing by link, by one-click or by deleting the account forgets every follow', async () => {
  const h = await createHarness({ env: { FOLLOW_HOSPITAL: '1' } });
  for (const email of ['link@example.test', 'click@example.test', 'acct@example.test', 'keep@example.test']) {
    await join(h, email, { follow: 'sickkids', confirm: false });
    await join(h, email, { follow: 'cheo' });
  }
  assert.equal((await follows(h)).length, 8, 'two follows each, from two signups before confirming');
  const token = (email) => new URL(h.mailer.messages.findLast((m) => m.to === email && m.template === 'confirm-signup').data.unsubscribeUrl).searchParams.get('t');
  await h.call('POST', '/api/unsubscribe', { body: { token: token('link@example.test') } });
  await h.call('POST', `/api/unsubscribe?t=${token('click@example.test')}`, { body: 'List-Unsubscribe=One-Click', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  const user = await h.signIn('acct@example.test');
  assert.equal((await h.call('POST', '/api/account/delete', { cookie: user.cookie, body: {} })).status, 200);
  assert.deepEqual(await follows(h), [{ email: 'keep@example.test', hospital_id: 'cheo' }, { email: 'keep@example.test', hospital_id: 'sickkids' }]);
});

serverTest("follow on: a follower's hospitals come first and the subject names them; everyone else's email is unchanged", async () => {
  const h = await createHarness({ env: { FOLLOW_HOSPITAL: '1' } });
  await join(h, 'f@example.test', { follow: 'cheo' });
  await join(h, 'plain@example.test');
  const feed = {
    ...FEED,
    hospitals: [{ id: 'sickkids', name: 'SickKids' }, { id: 'cheo', name: 'CHEO' }],
    postings: [posting('s1', { hospital_id: 'sickkids' }), posting('c1', { hospital_id: 'cheo' }), posting('s2', { hospital_id: 'sickkids' })],
  };
  const mailer = createFakeMailer({ mailingAddress: TEST_MAILING_ADDRESS });
  assert.equal((await fire(h, mailer, { feed, follow: true })).sent, 2);
  const [f, plain] = ['f@example.test', 'plain@example.test'].map((to) => mailer.messages.find((m) => m.to === to));
  assert.deepEqual(f.data.postings.map((p) => p.id), ['c1', 's1', 's2']);
  assert.equal(f.subject, 'New extern postings at CHEO (3)');
  assert.ok(f.text.includes('Hospitals you follow come first.'));
  assert.deepEqual(plain.data.postings.map((p) => p.id), ['s1', 'c1', 's2']);
  assert.equal(plain.subject, 'New extern postings (3)');
  assert.ok(!plain.text.includes('follow'));
  for (const m of mailer.messages) assertCasl(m);

  // A week in which the followed hospital posts nothing: the usual subject and order.
  const next = { ...feed, postings: [...feed.postings, posting('s3', { hospital_id: 'sickkids' })] };
  await fire(h, mailer, { feed: next, now: START + WEEK, follow: true });
  assert.equal(mailer.messages.find((m) => m.to === 'f@example.test' && m.data.postings[0].id === 's3').subject, 'New extern postings (1)');
});
