// Daily alerts (ROUNDUP_DAILY) and following a hospital (FOLLOW_HOSPITAL), audit rows F15, F59 and F60.
// Both flags are off in production. The first test proves that, with them off, signup and the roundup produce
// byte for byte what they produced before either feature existed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { contract } from '../server/contract.js';
import { createFakeMailer } from '../server/ports/mailer.js';
import { runRoundup } from '../workers/roundup/index.js';
import { createHarness, serverTest, SITE_URL, START } from './helpers/harness.mjs';

const WEEK = 7 * 86400;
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

  const mailer = createFakeMailer();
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

// sha256 of listStory() with no flags, taken from the code before ROUNDUP_DAILY and FOLLOW_HOSPITAL existed
// (commit 367d259). If a change to the list is meant, take the new value from the failure message.
const FLAGS_OFF = '0aac7547e55434338c96b191df3c411e9e48d1ce70bf7cb11c6e906cf1a051cc';

serverTest('flags off: signup, consent records and the roundup are byte for byte what they were before the flags', async () => {
  const today = await listStory();
  assert.equal(today.roundupMail.length, 4, 'two confirmed subscribers, two weeks with news');
  assert.equal(digest(today), FLAGS_OFF, `flags-off output changed: ${digest(today)}`);
  // Off means off: the flags at "0" and a `follow` in every signup change nothing.
  const off = await listStory({ env: { ROUNDUP_DAILY: '0', FOLLOW_HOSPITAL: '0' }, follow: 'first-health', roundup: { daily: false, follow: false } });
  assert.equal(digest(off), FLAGS_OFF);
});
