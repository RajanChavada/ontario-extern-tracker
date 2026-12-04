// The weekly roundup Worker (workers/roundup/index.js): who gets it, what it lists, and that it never sends twice.
// Subscribers are made through the real signup and confirm routes, so the unsubscribe links are the real ones.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contract } from '../server/contract.js';
import { MailerError, createFakeMailer } from '../server/ports/mailer.js';
import { runRoundup, scheduled, weekOf } from '../workers/roundup/index.js';
import { fakeD1 } from './helpers/fakeD1.mjs';
import { captureLogs, createHarness, randomHex, serverTest, SITE_URL, START, TEST_MAILING_ADDRESS } from './helpers/harness.mjs';

const KEY = 're' + '_' + randomHex(12);
const ADDRESS = '123 Example Street, Anytown ON A1A 1A1';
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

/** Subscribers in each state, through the real routes. */
async function subscribe(h, { confirmed = ['a@example.test', 'b@example.test'], pending = ['p@example.test'], unsubscribed = ['u@example.test'] } = {}) {
  const last = (email) => h.mailer.messages.findLast((m) => m.to === email && m.template === 'confirm-signup').data;
  for (const email of [...confirmed, ...pending, ...unsubscribed]) {
    await h.call('POST', '/api/signup', { body: { email, surface: 'web-home', consentVersion: contract.email.consentVersion }, ip: h.nextIp() });
  }
  for (const email of [...confirmed, ...unsubscribed]) {
    await h.call('POST', '/api/signup/confirm', { body: { token: new URL(last(email).confirmUrl).searchParams.get('t') } });
  }
  for (const email of unsubscribed) {
    await h.call('POST', '/api/unsubscribe', { body: { token: new URL(last(email).unsubscribeUrl).searchParams.get('t') } });
  }
}

/** One firing of the job against the harness database. */
function fire(h, mailer, { feed = FEED, now = START, fetched = [], sleeps = [], ...rest } = {}) {
  return runRoundup({
    store: h.store, mailer, now, siteUrl: SITE_URL, authSecret: h.env.AUTH_SECRET, maxSends: 40,
    fetch: async (url) => { fetched.push(url); return Response.json(feed); },
    sleep: async (ms) => { sleeps.push(ms); },
    ...rest,
  });
}
const recipients = (mailer) => mailer.messages.map((m) => m.to).sort();
const sends = (h) => h.store.all('SELECT email, status FROM roundup_sends ORDER BY email');

test('the run key is the Monday of the week, in UTC', () => {
  assert.equal(weekOf(START), '2027-01-11'); // START is Friday 2027-01-15
  assert.equal(weekOf(Date.UTC(2027, 0, 11) / 1000), '2027-01-11');
  assert.equal(weekOf(Date.UTC(2027, 0, 17, 23, 59) / 1000), '2027-01-11');
  assert.equal(weekOf(Date.UTC(2027, 0, 18) / 1000), '2027-01-18');
});

serverTest('the roundup goes to confirmed subscribers only, lists open postings with the talent pool labelled, and its one-click link unsubscribes', async () => {
  const h = await createHarness();
  await subscribe(h);
  const mailer = createFakeMailer({ mailingAddress: TEST_MAILING_ADDRESS });
  const fetched = [];
  assert.deepEqual(await fire(h, mailer, { fetched }), { runKey: '2027-01-11', status: 'done', sent: 2, failed: 0 });
  assert.deepEqual(fetched, [`${SITE_URL}/feed/v1/postings.json`]);
  assert.deepEqual(recipients(mailer), ['a@example.test', 'b@example.test'], 'no pending and no unsubscribed address');
  for (const m of mailer.messages) {
    assert.equal(m.template, 'roundup');
    assert.deepEqual(m.data.postings.map((p) => p.id), ['vac', 'pool'], 'closed and unconfirmed postings are left out');
    assert.ok(m.text.includes('POSTED VACANCY. First Health: Extern vac. Closing date 2027-02-01'));
    assert.ok(m.text.includes('TALENT POOL, not a posted vacancy. Pool Health: Extern pool. No closing date listed'));
    assert.equal(m.headers['List-Unsubscribe'], `<${m.data.oneClickUrl}>`);
  }
  const forA = mailer.messages.find((m) => m.to === 'a@example.test');
  const oneClick = await h.call('POST', forA.data.oneClickUrl.slice(SITE_URL.length), {
    body: 'List-Unsubscribe=One-Click', headers: { 'content-type': 'application/x-www-form-urlencoded' },
  });
  assert.equal(oneClick.status, 200);
  assert.equal((await h.store.first("SELECT status FROM subscribers WHERE email = 'a@example.test'")).status, 'unsubscribed');
});

serverTest('a double firing, a retry and the later firings that morning send nothing twice', async () => {
  const h = await createHarness();
  await subscribe(h);
  const mailer = createFakeMailer({ mailingAddress: TEST_MAILING_ADDRESS });
  const both = await Promise.all([fire(h, mailer), fire(h, mailer)]);
  assert.equal(both[0].sent + both[1].sent, 2);
  assert.deepEqual(recipients(mailer), ['a@example.test', 'b@example.test']);
  const fetched = [];
  for (const later of [0, 900, 3 * 3600]) assert.deepEqual(await fire(h, mailer, { now: START + later, fetched }), { runKey: '2027-01-11', status: 'done', sent: 0, failed: 0 });
  assert.equal(mailer.messages.length, 2);
  assert.deepEqual(fetched, [], 'a finished week does not even load the feed');
});

serverTest('next week lists only what is new since the last roundup, and a week with nothing new sends nothing', async () => {
  const h = await createHarness();
  await subscribe(h);
  const mailer = createFakeMailer({ mailingAddress: TEST_MAILING_ADDRESS });
  await fire(h, mailer);
  assert.deepEqual(await fire(h, mailer, { now: START + WEEK }), { runKey: '2027-01-18', status: 'skipped', sent: 0, failed: 0 });
  assert.equal(mailer.messages.length, 2, 'no email for an empty week');
  assert.deepEqual(await h.store.first("SELECT status, postings_json FROM roundup_runs WHERE run_key = '2027-01-18'"), { status: 'skipped', postings_json: '[]' });

  const feed = { ...FEED, postings: [...FEED.postings, posting('fresh'), posting('fresh-closed', { status: 'closed' }), { ...FEED.postings[3], status: 'open' }] };
  assert.equal((await fire(h, mailer, { now: START + 2 * WEEK, feed })).sent, 2);
  const latest = mailer.messages.slice(2);
  assert.deepEqual(latest.map((m) => m.data.postings.map((p) => p.id)), [['fresh', 'maybe'], ['fresh', 'maybe']], 'an unconfirmed posting is announced once it is open');
});

serverTest('one failing recipient does not stop the run, and a rate limit is retried with backoff', async () => {
  const h = await createHarness();
  await subscribe(h, { confirmed: ['a@example.test', 'b@example.test', 'c@example.test'] });
  const fake = createFakeMailer({ mailingAddress: TEST_MAILING_ADDRESS });
  let limited = false;
  const mailer = {
    async send(message) {
      if (message.to === 'a@example.test') throw new MailerError('provider_rejected', 422);
      if (message.to === 'b@example.test' && !limited) {
        limited = true;
        throw new MailerError('provider_rejected', 429);
      }
      return fake.send(message);
    },
  };
  const sleeps = [];
  assert.deepEqual(await fire(h, mailer, { sleeps }), { runKey: '2027-01-11', status: 'done', sent: 2, failed: 1 });
  assert.deepEqual(recipients(fake), ['b@example.test', 'c@example.test']);
  assert.ok(sleeps.includes(2000), 'backoff before the retry');
  assert.ok(sleeps.filter((ms) => ms === 600).length >= 2, 'a pause between sends');
  assert.deepEqual(await sends(h), [
    { email: 'a@example.test', status: 'failed' }, { email: 'b@example.test', status: 'sent' }, { email: 'c@example.test', status: 'sent' },
  ]);
});

serverTest('an account-level error stops the run and releases everyone not reached; a later firing finishes it', async () => {
  const h = await createHarness();
  await subscribe(h);
  const broken = { send: async () => { throw new MailerError('provider_rejected', 401); } };
  assert.deepEqual(await fire(h, broken), { runKey: '2027-01-11', status: 'stopped', stopped: 'provider_rejected 401', sent: 0, failed: 0 });
  assert.deepEqual(await sends(h), [], 'nobody is marked, so nobody is skipped');
  assert.equal((await h.store.first('SELECT status FROM roundup_runs')).status, 'sending');

  const mailer = createFakeMailer({ mailingAddress: TEST_MAILING_ADDRESS });
  assert.deepEqual(await fire(h, mailer, { now: START + 900 }), { runKey: '2027-01-11', status: 'done', sent: 2, failed: 0 });
  assert.deepEqual(recipients(mailer), ['a@example.test', 'b@example.test']);
});

serverTest('the per-firing cap leaves the run open, and someone who unsubscribes meanwhile gets nothing', async () => {
  const h = await createHarness();
  await subscribe(h, { confirmed: ['a@example.test', 'b@example.test', 'c@example.test'] });
  const mailer = createFakeMailer({ mailingAddress: TEST_MAILING_ADDRESS });
  assert.deepEqual(await fire(h, mailer, { maxSends: 1 }), { runKey: '2027-01-11', status: 'sending', stopped: null, sent: 1, failed: 0 });
  assert.deepEqual(recipients(mailer), ['a@example.test']);

  const bToken = new URL(h.mailer.messages.findLast((m) => m.to === 'b@example.test').data.unsubscribeUrl).searchParams.get('t');
  await h.call('POST', '/api/unsubscribe', { body: { token: bToken } });
  assert.equal((await fire(h, mailer, { now: START + 900, maxSends: 1 })).sent, 1);
  assert.equal((await fire(h, mailer, { now: START + 1800, maxSends: 1 })).status, 'done');
  assert.deepEqual(recipients(mailer), ['a@example.test', 'c@example.test']);
});

serverTest('a dry run counts, sends nothing and writes nothing', async () => {
  const h = await createHarness();
  await subscribe(h);
  const mailer = createFakeMailer({ mailingAddress: TEST_MAILING_ADDRESS });
  assert.deepEqual(await fire(h, mailer, { dryRun: true }), { runKey: '2027-01-11', status: 'dry-run', postings: 2, recipients: 2, sent: 0, failed: 0 });
  assert.equal(mailer.messages.length, 0);
  assert.equal(await h.count('roundup_runs'), 0);
  assert.equal(await h.count('roundup_sends'), 0);
});

/** The Worker's own entry point, with the global fetch answering for the feed and for Resend. */
async function cron(h, env, now = START) {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return String(url).endsWith('/feed/v1/postings.json') ? Response.json(FEED) : new Response('{"id":"fake"}', { status: 200 });
  };
  let error = null;
  const lines = await captureLogs(async () => {
    error = await scheduled({ scheduledTime: now * 1000 }, { DB: fakeD1(h.store.db), SITE_URL, AUTH_SECRET: h.env.AUTH_SECRET, ...env }).then(() => null, (e) => e);
  });
  globalThis.fetch = realFetch;
  return { calls, lines, error };
}

serverTest('the cron refuses to run, loudly, without a provider key or a real mailing address (CASL)', async () => {
  const h = await createHarness();
  await subscribe(h);
  for (const [env, reason] of [
    [{ MAILING_ADDRESS: ADDRESS }, /RESEND_API_KEY/],
    [{ RESEND_API_KEY: KEY }, /MAILING_ADDRESS/],
    [{ RESEND_API_KEY: KEY, MAILING_ADDRESS: '   ' }, /MAILING_ADDRESS/],
    [{ RESEND_API_KEY: KEY, MAILING_ADDRESS: ADDRESS, AUTH_SECRET: 'short' }, /AUTH_SECRET/],
  ]) {
    const { calls, lines, error } = await cron(h, env);
    assert.match(error?.message ?? '', reason);
    assert.deepEqual(calls, [], 'nothing fetched, nothing sent');
    assert.match(lines[0], /^mail status: provider resend, mailer configured: (yes|no), address set: (yes|no)$/);
  }
  assert.equal(await h.count('roundup_runs'), 0);
});

serverTest('the cron sends through Resend and logs counts only', async () => {
  const h = await createHarness();
  await subscribe(h);
  const { calls, lines, error } = await cron(h, { RESEND_API_KEY: KEY, MAILING_ADDRESS: ADDRESS });
  assert.equal(error, null);
  assert.deepEqual(lines, ['mail status: provider resend, mailer configured: yes, address set: yes', 'roundup runKey=2027-01-11 status=done sent=2 failed=0']);
  assert.ok(!lines.join('\n').includes('@') && !lines.join('\n').includes(KEY), 'no address and no key in the log');
  const mails = calls.filter((c) => c.url === 'https://api.resend.com/emails');
  assert.equal(mails.length, 2);
  for (const { init } of mails) {
    const body = JSON.parse(init.body);
    assert.equal(init.headers.Authorization, `Bearer ${KEY}`);
    assert.match(init.headers['Idempotency-Key'], /^roundup\/[0-9a-f]{64}$/);
    assert.ok(body.text.includes(`Mailing address: ${ADDRESS}`));
    assert.equal(body.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  }
  // The dry-run flag works with no key at all.
  const dry = await cron(await createHarness(), { ROUNDUP_DRY_RUN: '1' });
  assert.equal(dry.error, null);
  assert.equal(dry.calls.filter((c) => c.url === 'https://api.resend.com/emails').length, 0);
  assert.match(dry.lines[1], /^roundup runKey=2027-01-11 status=dry-run postings=2 recipients=0 /);
});
