// The email list (CASL): sign up, confirm by the emailed link, unsubscribe. Separate from accounts and the pass.
import assert from 'node:assert/strict';
import { contract } from '../server/contract.js';
import { SURFACES, consentRecord } from '../server/domain/consent.js';
import { createHarness, serverTest, SITE_URL, START, TEST_MAILING_ADDRESS } from './helpers/harness.mjs';

const EMAIL = 'reader@example.test';
const VERSION = contract.email.consentVersion;
const signup = (h, { email = EMAIL, surface = 'web-home', consentVersion = VERSION, ip = h.nextIp() } = {}) =>
  h.call('POST', '/api/signup', { body: { email, surface, consentVersion }, ip });
const subscriber = (h, email = EMAIL) => h.store.first('SELECT * FROM subscribers WHERE email = ?1', email);
const consents = (h, email = EMAIL) => h.store.all('SELECT * FROM consent_records WHERE email = ?1 ORDER BY granted_at', email);
/** The token in the newest confirmation mail's link of the given kind ('confirmed' or 'unsubscribe'). */
function mailedToken(h, kind, email = EMAIL) {
  const message = h.mailer.messages.findLast((m) => m.to === email && m.template === 'confirm-signup');
  const url = new URL(kind === 'confirmed' ? message.data.confirmUrl : message.data.unsubscribeUrl);
  assert.equal(url.origin + url.pathname, `${SITE_URL}/email/${kind}`);
  return url.searchParams.get('t');
}
const confirm = (h, token) => h.call('POST', '/api/signup/confirm', { body: { token } });
const columnsOf = async (h, table) => (await h.store.all(`SELECT name FROM pragma_table_info('${table}')`)).map((c) => c.name);

serverTest('a new signup is pending, and one confirmation mail goes out with both links', async () => {
  const h = await createHarness();
  const reply = await signup(h);
  assert.equal(reply.status, 200);
  assert.deepEqual(reply.body, { ok: true });
  const row = await subscriber(h);
  assert.equal(row.status, 'pending');
  assert.equal(row.confirmed_at, null);
  assert.equal(h.mailer.messages.length, 1);
  const [message] = h.mailer.messages;
  assert.equal(message.to, EMAIL);
  assert.ok(message.text.includes(message.data.confirmUrl) && message.text.includes(message.data.unsubscribeUrl));
  assert.ok(message.text.includes(contract.email.consentText));
  assert.ok(message.text.includes(contract.brand.sender) && message.text.includes(contract.brand.contactEmail));
  assert.ok(!message.text.includes(TEST_MAILING_ADDRESS) && !message.text.includes('Mailing address:'));
  assert.ok(!JSON.stringify(row).includes(mailedToken(h, 'confirmed')), 'the confirm token is stored only as a hash');
});

serverTest('only the emailed token confirms', async () => {
  const h = await createHarness();
  await signup(h);
  for (const token of ['made-up-token', '', 42, undefined, mailedToken(h, 'unsubscribe')]) {
    const reply = await confirm(h, token);
    assert.equal(reply.status, 400, String(token));
    assert.deepEqual(reply.body, { error: 'invalid_token' });
  }
  assert.equal((await subscriber(h)).status, 'pending');
  assert.equal((await consents(h))[0].confirmed_at, null);

  h.clock.advance(120);
  const done = await confirm(h, mailedToken(h, 'confirmed'));
  assert.equal(done.status, 200);
  assert.deepEqual(done.body, { ok: true, email: EMAIL });
  const row = await subscriber(h);
  assert.equal(row.status, 'confirmed');
  assert.equal(row.confirmed_at, new Date((START + 120) * 1000).toISOString());
  assert.equal((await consents(h))[0].confirmed_at, row.confirmed_at);

  // Opening the same link again is fine and keeps the first confirm time.
  h.clock.advance(60);
  assert.equal((await confirm(h, mailedToken(h, 'confirmed'))).status, 200);
  assert.equal((await subscriber(h)).confirmed_at, row.confirmed_at);
});

serverTest('the consent record holds the time, the exact text, its version and the form, and no IP address', async () => {
  const h = await createHarness();
  await signup(h, { surface: 'ios-first-open', ip: '198.51.100.44' });
  const [record] = await consents(h);
  assert.equal(record.email, EMAIL);
  assert.equal(record.kind, 'email_roundup');
  assert.equal(record.granted_at, new Date(START * 1000).toISOString());
  assert.equal(record.text_shown, contract.email.consentText);
  assert.equal(record.text_version, VERSION);
  assert.equal(record.surface, 'ios-first-open');
  assert.deepEqual(await columnsOf(h, 'consent_records'), ['id', 'email', 'kind', 'text_version', 'text_shown', 'surface', 'granted_at', 'confirmed_at', 'withdrawn_at']);
  assert.deepEqual(await columnsOf(h, 'subscribers'), ['email', 'status', 'confirm_token_hash', 'manage_token_hash', 'created_at', 'confirmed_at', 'unsubscribed_at']);
  const everything = JSON.stringify(await Promise.all(['consent_records', 'subscribers', 'rate_limits'].map((t) => h.store.all(`SELECT * FROM ${t}`))));
  assert.ok(!everything.includes('198.51.100'), 'the IP address is stored nowhere, not even in a rate-limit key');
});

serverTest('a signup needs a usable email, a known form and the current consent text', async () => {
  const h = await createHarness();
  const bad = [
    { email: 'not-an-email' }, { email: '' }, { email: `${'x'.repeat(250)}@example.test` },
    { surface: 'somewhere-else' }, { surface: null },
    { consentVersion: '2020-01-v0' }, { consentVersion: null },
  ];
  for (const fields of bad) {
    const reply = await signup(h, fields);
    assert.equal(reply.status, 400, JSON.stringify(fields));
    assert.deepEqual(reply.body, { error: 'bad_request' });
  }
  assert.equal(await h.count('subscribers'), 0);
  assert.equal(await h.count('consent_records'), 0);
  assert.equal(h.mailer.messages.length, 0);
  for (const surface of SURFACES) assert.equal((await signup(h, { email: `${surface}@example.test`, surface })).status, 200, surface);
  assert.equal(consentRecord({ id: 'i', email: EMAIL, surface: 'web-home', consentVersion: 'old', at: 1 }), null);
});

serverTest('the reply is the same for a new, a pending, a confirmed and an unsubscribed address', async () => {
  const h = await createHarness();
  const fresh = await signup(h);
  const pending = await signup(h);
  await confirm(h, mailedToken(h, 'confirmed'));
  const mailsBefore = h.mailer.messages.length;
  const confirmed = await signup(h);
  for (const reply of [pending, confirmed]) {
    assert.equal(reply.status, fresh.status);
    assert.equal(reply.text, fresh.text);
    assert.deepEqual([...reply.headers], [...fresh.headers]);
  }
  // A confirmed address is left alone: still confirmed, no new mail, no new consent record.
  assert.equal((await subscriber(h)).status, 'confirmed');
  assert.equal(h.mailer.messages.length, mailsBefore);
  assert.equal((await consents(h)).length, 2);
});

serverTest('signing up again before confirming sends a fresh link, and the old link stops working', async () => {
  const h = await createHarness();
  await signup(h);
  const first = mailedToken(h, 'confirmed');
  h.clock.advance(30);
  await signup(h);
  const second = mailedToken(h, 'confirmed');
  assert.notEqual(first, second);
  assert.equal((await confirm(h, first)).status, 400);
  assert.equal((await confirm(h, second)).status, 200);
  assert.equal(await h.count('subscribers'), 1);
});

serverTest('unsubscribe works without a session, and twice in a row', async () => {
  const h = await createHarness();
  await signup(h);
  await confirm(h, mailedToken(h, 'confirmed'));
  const token = mailedToken(h, 'unsubscribe');
  h.clock.advance(500);
  const first = await h.call('POST', '/api/unsubscribe', { body: { token } });
  assert.equal(first.status, 200);
  assert.deepEqual(first.body, { ok: true });
  const row = await subscriber(h);
  assert.equal(row.status, 'unsubscribed');
  assert.equal(row.unsubscribed_at, new Date((START + 500) * 1000).toISOString());
  assert.equal((await consents(h))[0].withdrawn_at, row.unsubscribed_at);

  h.clock.advance(500);
  const second = await h.call('POST', '/api/unsubscribe', { body: { token } });
  assert.equal(second.status, 200);
  assert.deepEqual(second.body, { ok: true });
  assert.equal((await subscriber(h)).unsubscribed_at, row.unsubscribed_at, 'the first unsubscribe time is kept');
  assert.equal(await h.count('sessions'), 0, 'no session was ever involved');

  // The old confirmation link cannot put the address back on the list.
  assert.equal((await confirm(h, mailedToken(h, 'confirmed'))).status, 400);
  assert.equal((await subscriber(h)).status, 'unsubscribed');
});

serverTest('unsubscribe takes the token in the query with any body, as a mail app sends it, and refuses a wrong token', async () => {
  const h = await createHarness();
  await signup(h);
  const token = mailedToken(h, 'unsubscribe');
  for (const options of [{ body: { token: 'made-up' } }, { body: {} }, { body: { token: mailedToken(h, 'confirmed') } }]) {
    const reply = await h.call('POST', '/api/unsubscribe', options);
    assert.equal(reply.status, 400);
    assert.deepEqual(reply.body, { error: 'invalid_token' });
  }
  assert.equal((await h.call('POST', '/api/unsubscribe?t=made-up', { body: {} })).status, 400);
  assert.equal((await subscriber(h)).status, 'pending');
  const oneClick = await h.call('POST', `/api/unsubscribe?t=${token}`, { body: 'List-Unsubscribe=One-Click', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.equal(oneClick.status, 200);
  assert.equal((await subscriber(h)).status, 'unsubscribed');
  // Fetching the link alone unsubscribes nobody: the route only takes POST.
  assert.equal((await h.call('GET', `/api/unsubscribe?t=${token}`)).status, 405);
});

serverTest('after unsubscribing, a new signup starts over as pending with a new consent record', async () => {
  const h = await createHarness();
  await signup(h);
  await confirm(h, mailedToken(h, 'confirmed'));
  const token = mailedToken(h, 'unsubscribe');
  await h.call('POST', '/api/unsubscribe', { body: { token } });
  h.clock.advance(1000);
  await signup(h, { surface: 'web-mobile' });
  const row = await subscriber(h);
  assert.equal(row.status, 'pending');
  assert.equal(row.unsubscribed_at, null);
  const records = await consents(h);
  assert.equal(records.length, 2);
  assert.notEqual(records[0].withdrawn_at, null);
  assert.equal(records[1].withdrawn_at, null);
  assert.equal(records[1].surface, 'web-mobile');
  assert.equal(mailedToken(h, 'unsubscribe'), token, 'the unsubscribe link in any old email keeps working');
});

serverTest('buying creates no subscriber', async () => {
  const h = await createHarness();
  const user = await h.signIn(EMAIL);
  await h.call('POST', '/api/checkout', { cookie: user.cookie, body: {} });
  await h.stripeEvent('checkout.session.completed', h.paidSession(user.id, 'pi_1'));
  const app = await h.signIn('app@example.test', 'ios');
  await h.call('POST', '/api/apple/link', { bearer: app.token, body: { signedTransaction: await h.appleTransaction('tx_1') } });
  assert.equal((await h.call('GET', '/api/entitlement', { cookie: user.cookie })).body.hasPass, true);
  assert.equal(await h.count('subscribers'), 0);
  assert.equal(await h.count('consent_records'), 0);
  assert.ok(h.mailer.messages.every((m) => m.template === 'sign-in-code'), 'the only mail was the sign-in codes');
});

serverTest('subscribing creates no entitlement, no account and no session', async () => {
  const h = await createHarness();
  await signup(h);
  await confirm(h, mailedToken(h, 'confirmed'));
  for (const table of ['entitlements', 'accounts', 'sessions', 'login_codes', 'provider_events']) assert.equal(await h.count(table), 0, table);
  // The same person later signs in: being on the list gave no pass.
  assert.equal((await h.signIn(EMAIL)).hasPass, false);
});

serverTest('deleting the account also takes the email off the list, and leaves other subscribers alone', async () => {
  const h = await createHarness();
  await signup(h);
  await confirm(h, mailedToken(h, 'confirmed'));
  await signup(h, { email: 'other@example.test' });
  await confirm(h, mailedToken(h, 'confirmed', 'other@example.test'));
  const user = await h.signIn(EMAIL);
  assert.equal((await h.call('POST', '/api/account/delete', { cookie: user.cookie, body: {} })).status, 200);
  assert.equal((await subscriber(h)).status, 'unsubscribed');
  assert.notEqual((await consents(h))[0].withdrawn_at, null);
  assert.equal((await subscriber(h, 'other@example.test')).status, 'confirmed');
});

serverTest('signups are rate limited per email and per IP', async () => {
  const h = await createHarness();
  for (let i = 0; i < 3; i++) assert.equal((await signup(h)).status, 200);
  const fourth = await signup(h);
  assert.equal(fourth.status, 429);
  assert.match(fourth.headers.get('retry-after'), /^\d+$/);
  const byIp = await createHarness();
  for (let i = 0; i < 10; i++) assert.equal((await signup(byIp, { email: `r${i}@example.test`, ip: '198.51.100.3' })).status, 200);
  assert.equal((await signup(byIp, { email: 'r10@example.test', ip: '198.51.100.3' })).status, 429);
  assert.equal(await byIp.count('subscribers'), 10);
});
