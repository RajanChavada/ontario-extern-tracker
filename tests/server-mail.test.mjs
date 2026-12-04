// Production email: the templates, the Resend mailer over a fake fetch, the CASL address guard, the factory,
// the status line, the welcome after confirming, and what sign-in and signup answer when mail cannot go out.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contract } from '../server/contract.js';
import {
  LIST_TEMPLATES, MailerError, createMailer, createResendMailer, mailStatus, renderMail, unconfiguredMailer,
} from '../server/ports/mailer.js';
import { captureLogs, createHarness, randomHex, serverTest, SITE_URL } from './helpers/harness.mjs';

// The prefix is joined so the repo never holds a key-like string.
const KEY = 're' + '_' + randomHex(12);
const EMAIL = 'reader@example.test';
const ADDRESS = '123 Example Street, Anytown ON A1A 1A1';
const LINKS = { unsubscribeUrl: 'https://ontarioexterns.ca/email/unsubscribe?t=abc', oneClickUrl: 'https://ontarioexterns.ca/api/unsubscribe?t=abc' };
const POSTINGS = [
  { id: 'v', hospital: 'Vacancy Health', title: 'Clinical Extern', type: 'vacancy', closesOn: '2027-01-20', url: 'https://ontarioexterns.ca/p/v' },
  { id: 'pool', hospital: 'Pool Health', title: 'Extern Pool', type: 'talent_pool', closesOn: null, url: 'https://ontarioexterns.ca/p/pool' },
];
const SAMPLE = {
  'sign-in-code': { code: '482913' },
  'confirm-signup': { confirmUrl: 'https://ontarioexterns.ca/email/confirmed?t=c', ...LINKS },
  welcome: { trackerUrl: 'https://ontarioexterns.ca', ...LINKS },
  roundup: { postings: POSTINGS, ...LINKS },
};

/** A fetch that records each call and answers `status`. */
function fakeFetch(status = 200) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return new Response('{"id":"fake"}', { status });
  };
  return { calls, fetch };
}
const resend = ({ status, ...options } = {}) => {
  const { calls, fetch } = fakeFetch(status);
  return { calls, mailer: createResendMailer({ apiKey: KEY, from: 'Sender <alerts@example.test>', replyTo: 'reply@example.test', mailingAddress: ADDRESS, fetch, ...options }) };
};
const signupBody = (email = EMAIL) => ({ email, surface: 'web-home', consentVersion: contract.email.consentVersion });

test('the sign-in code is in the subject, and the code email is not list mail', () => {
  const m = renderMail('sign-in-code', SAMPLE['sign-in-code']);
  assert.equal(m.subject, 'Your Extern Insider code is 482913');
  assert.ok(m.text.includes('Your sign-in code is 482913') && m.html.includes('482913'));
  assert.deepEqual(m.headers, {});
  assert.ok(!/unsubscribe/i.test(m.text + m.html), 'no unsubscribe link on a transactional email');
});

test('every list email has a visible unsubscribe link, the one-click headers, the footer and a plain text part', () => {
  assert.deepEqual(LIST_TEMPLATES, ['confirm-signup', 'welcome', 'roundup']);
  for (const template of LIST_TEMPLATES) {
    const m = renderMail(template, SAMPLE[template]);
    assert.deepEqual(m.headers, { 'List-Unsubscribe': `<${LINKS.oneClickUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }, template);
    assert.ok(m.text.includes(`Unsubscribe:\n${LINKS.unsubscribeUrl}`), `${template}: unsubscribe link in the text`);
    assert.ok(m.html.includes(`href="${LINKS.unsubscribeUrl}"`), `${template}: unsubscribe link in the html`);
    for (const piece of [contract.brand.sender, contract.brand.contactEmail, contract.brand.independentShort, 'You are getting this because']) {
      assert.ok(m.text.includes(piece) && m.html.includes(piece), `${template}: footer has "${piece}"`);
    }
    assert.ok(!m.text.includes('Mailing address:') && !m.html.includes('Mailing address:'), `${template}: no mailing address line`);
    assert.match(m.html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
    assert.ok(!(m.subject + m.text + m.html).includes(String.fromCharCode(0x2014)), `${template}: no em dash`);
    assert.throws(() => renderMail(template, { ...SAMPLE[template], oneClickUrl: undefined }), /oneClickUrl/);
    assert.throws(() => renderMail(template, { ...SAMPLE[template], unsubscribeUrl: '' }), /unsubscribeUrl/);
  }
});

test('the footer is sender, contact email and unsubscribe; it never includes a mailing address', async () => {
  const fallback = renderMail('welcome', SAMPLE.welcome).text;
  assert.equal(contract.address.postal, '');
  assert.doesNotMatch(fallback, /Mailing address:/);
  assert.doesNotMatch(fallback, /Agosto|L7A|5B1/);
  assert.match(fallback, new RegExp(`Sent by ${contract.brand.sender}`));
  assert.match(fallback, new RegExp(`Contact: ${contract.brand.contactEmail}`));
  assert.match(fallback, /Unsubscribe:/);
  // Even if a mailing address is passed or set in the environment, it stays out of the email.
  assert.doesNotMatch(renderMail('welcome', SAMPLE.welcome, { mailingAddress: ` ${ADDRESS} ` }).text, /Mailing address:/);
  assert.ok(!renderMail('welcome', SAMPLE.welcome, { mailingAddress: ` ${ADDRESS} ` }).text.includes(ADDRESS));
  const { calls, fetch } = fakeFetch();
  await createMailer({ RESEND_API_KEY: KEY, MAILING_ADDRESS: ADDRESS }, { fetch }).send({ to: EMAIL, template: 'roundup', data: SAMPLE.roundup });
  assert.doesNotMatch(calls[0].body.text, /Mailing address:/);
  assert.ok(!calls[0].body.text.includes(ADDRESS) && !calls[0].body.html.includes(ADDRESS));
  assert.match(calls[0].body.text, new RegExp(`Contact: ${contract.brand.contactEmail}`));
});

test('the confirmation email states how long the link works and that nothing else comes first', () => {
  const { text } = renderMail('confirm-signup', SAMPLE['confirm-signup']);
  assert.ok(text.includes('The link works for 7 days. We will not email you anything else until you confirm.'));
  assert.ok(text.includes(contract.email.consentText) && text.includes(SAMPLE['confirm-signup'].confirmUrl));
});

test('the welcome email says what to expect, how to stop, and links the free tracker, with no sales pitch', () => {
  const m = renderMail('welcome', SAMPLE.welcome);
  for (const piece of ['About once a week in hiring season', 'When nothing new is posted, we send nothing.', 'unsubscribe link at the bottom of any email', `See every posting on the free tracker:\n${SAMPLE.welcome.trackerUrl}`]) {
    assert.ok(m.text.includes(piece), piece);
  }
  for (const word of ['pass', 'buy', '$', 'guarantee', 'offer']) assert.ok(!m.text.toLowerCase().includes(word), `no "${word}"`);
});

test('the roundup labels a talent pool as a talent pool, never as a vacancy', () => {
  const m = renderMail('roundup', SAMPLE.roundup);
  assert.equal(m.subject, 'New extern postings (2)');
  const lines = m.text.split('\n');
  assert.equal(lines.find((l) => l.includes('Pool Health')), 'TALENT POOL, not a posted vacancy. Pool Health: Extern Pool. No closing date listed:');
  assert.equal(lines.find((l) => l.includes('Vacancy Health')), 'POSTED VACANCY. Vacancy Health: Clinical Extern. Closing date 2027-01-20:');
  assert.ok(m.text.includes(contract.feed.labels.poolWebNote));
  assert.ok(!renderMail('roundup', { ...SAMPLE.roundup, postings: [POSTINGS[0]] }).text.includes(contract.feed.labels.poolWebNote), 'the pool note only when a pool is listed');
  const unknown = renderMail('roundup', { ...SAMPLE.roundup, postings: [{ ...POSTINGS[0], type: 'something-new' }] }).text;
  assert.ok(unknown.includes(`${contract.feed.labels.types.unstated}. Vacancy Health`), 'an unknown type never reads as a vacancy');
});

test('the Resend mailer posts one request with the right shape, the auth header and an idempotency key', async () => {
  const { calls, mailer } = resend();
  const message = { to: EMAIL, template: 'roundup', data: SAMPLE.roundup };
  await mailer.send(message);
  assert.equal(calls.length, 1);
  const [{ url, init, body }] = calls;
  assert.equal(url, 'https://api.resend.com/emails');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.Authorization, `Bearer ${KEY}`);
  assert.equal(init.headers['Content-Type'], 'application/json');
  assert.match(init.headers['Idempotency-Key'], /^roundup\/[0-9a-f]{64}$/);
  assert.deepEqual(Object.keys(body).sort(), ['from', 'headers', 'html', 'reply_to', 'subject', 'text', 'to']);
  assert.equal(body.to, EMAIL);
  assert.equal(body.from, 'Sender <alerts@example.test>');
  assert.equal(body.reply_to, 'reply@example.test');
  assert.deepEqual(body.headers, renderMail('roundup', SAMPLE.roundup).headers);
  assert.ok(body.text.length > 0 && body.html.startsWith('<!doctype html>'));

  // The same message again carries the same key, so Resend sends it once. Another message gets another key.
  await mailer.send(message);
  await mailer.send({ ...message, to: 'other@example.test' });
  assert.equal(calls[1].init.headers['Idempotency-Key'], init.headers['Idempotency-Key']);
  assert.notEqual(calls[2].init.headers['Idempotency-Key'], init.headers['Idempotency-Key']);
});

test('createMailer: defaults for from and reply-to, overrides from env, and the unconfigured mailer without a key', async () => {
  const { calls, fetch } = fakeFetch();
  await createMailer({ RESEND_API_KEY: ` ${KEY} `, MAILING_ADDRESS: ADDRESS }, { fetch }).send({ to: EMAIL, template: 'welcome', data: SAMPLE.welcome });
  assert.equal(calls[0].body.from, 'Extern Insider <alerts@ontarioexterns.ca>');
  assert.equal(calls[0].body.reply_to, contract.brand.contactEmail);
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${KEY}`, 'the key is trimmed');
  await createMailer({ RESEND_API_KEY: KEY, MAILING_ADDRESS: ADDRESS, MAIL_FROM: 'Other <o@example.test>', MAIL_REPLY_TO: 'r@example.test' }, { fetch })
    .send({ to: EMAIL, template: 'welcome', data: SAMPLE.welcome });
  assert.equal(calls[1].body.from, 'Other <o@example.test>');
  assert.equal(calls[1].body.reply_to, 'r@example.test');

  for (const env of [{}, { RESEND_API_KEY: '  ' }, { MAIL_PROVIDER: 'nope', RESEND_API_KEY: KEY }]) {
    assert.equal(createMailer(env, { fetch }), unconfiguredMailer, JSON.stringify(Object.keys(env)));
  }
  // The provider is injectable: anything that implements send() under a provider name.
  const made = [];
  const providers = { resend: (settings) => { made.push(settings); return { send: async () => {} }; } };
  await createMailer({ RESEND_API_KEY: KEY, MAILING_ADDRESS: ADDRESS }, { fetch, providers }).send({ to: EMAIL, template: 'welcome', data: SAMPLE.welcome });
  assert.equal(made.length, 1);
  assert.equal(made[0].fetch, fetch);
  assert.equal(made[0].mailingAddress, ADDRESS);
  assert.equal(calls.length, 2, 'the injected provider replaced Resend');
});

test('a Resend error carries the status only, never the key, the address or the reply body, and nothing is logged', async () => {
  const lines = await captureLogs(async () => {
    for (const status of [401, 422, 429, 500]) {
      const fetch = async () => new Response(JSON.stringify({ message: `bad ${KEY} for ${EMAIL}` }), { status });
      const err = await createResendMailer({ apiKey: KEY, from: 'a@example.test', replyTo: 'b@example.test', mailingAddress: ADDRESS, fetch })
        .send({ to: EMAIL, template: 'sign-in-code', data: SAMPLE['sign-in-code'] }).catch((e) => e);
      assert.ok(err instanceof MailerError);
      assert.equal(err.code, 'provider_rejected');
      assert.equal(err.status, status);
      assert.equal(err.message, `provider_rejected ${status}`);
      const shown = `${err.message} ${err.stack} ${JSON.stringify(err)}`;
      assert.ok(!shown.includes(KEY) && !shown.includes(EMAIL) && !shown.includes('482913'));
    }
    const offline = async () => { throw new TypeError(`connect failed, Authorization: Bearer ${KEY}`); };
    const err = await createResendMailer({ apiKey: KEY, from: 'a@example.test', replyTo: 'b@example.test', mailingAddress: ADDRESS, fetch: offline })
      .send({ to: EMAIL, template: 'sign-in-code', data: SAMPLE['sign-in-code'] }).catch((e) => e);
    assert.equal(err.code, 'provider_unreachable');
    assert.ok(!`${err.message} ${err.stack}`.includes(KEY));
  });
  assert.deepEqual(lines, []);
});

test('list mail and the sign-in code both send when no mailing address is set, and the body has no postal line', async () => {
  for (const mailingAddress of [undefined, '', '   ']) {
    const { calls, mailer } = resend({ mailingAddress });
    for (const template of LIST_TEMPLATES) {
      await mailer.send({ to: EMAIL, template, data: SAMPLE[template] });
    }
    await mailer.send({ to: EMAIL, template: 'sign-in-code', data: SAMPLE['sign-in-code'] });
    assert.equal(calls.length, LIST_TEMPLATES.length + 1);
    for (const call of calls) {
      assert.doesNotMatch(call.body.text, /Mailing address:/);
      assert.doesNotMatch(call.body.text, /Agosto|L7A|5B1/);
      assert.match(call.body.text, new RegExp(`Contact: ${contract.brand.contactEmail}`));
    }
  }
});

test('mailStatus says yes or no and never holds a value', () => {
  const env = { RESEND_API_KEY: KEY, MAILING_ADDRESS: ADDRESS, MAIL_FROM: 'Private <p@example.test>', MAIL_REPLY_TO: 'r@example.test' };
  const status = mailStatus(env);
  assert.deepEqual([status.configured, status.addressSet], [true, true]);
  assert.equal(status.line, 'mail status: provider resend, mailer configured: yes, address set: yes');
  for (const value of Object.values(env)) assert.ok(!status.line.includes(value));
  assert.equal(mailStatus({}).line, 'mail status: provider resend, mailer configured: no, address set: no');
  assert.equal(mailStatus({ RESEND_API_KEY: KEY, MAILING_ADDRESS: '' }).addressSet, false, 'an empty mailing address is not set');
  assert.equal(mailStatus({ MAIL_PROVIDER: 'made-up-provider', RESEND_API_KEY: KEY }).line, 'mail status: provider unknown, mailer configured: no, address set: no');
});

serverTest('when mail cannot go out, sign-in and signup answer 503 email_not_sent, and the log has no address', async () => {
  const h = await createHarness();
  h.ports.mailer = unconfiguredMailer;
  const lines = await captureLogs(async () => {
    const code = await h.call('POST', '/api/auth/request-code', { body: { email: EMAIL }, ip: h.nextIp() });
    assert.equal(code.status, 503);
    assert.deepEqual(code.body, { error: 'email_not_sent' });
    const signup = await h.call('POST', '/api/signup', { body: signupBody(), ip: h.nextIp() });
    assert.equal(signup.status, 503);
    assert.deepEqual(signup.body, { error: 'email_not_sent' });
  });
  assert.deepEqual(lines, ['mail not sent sign-in-code mailer_not_configured', 'mail not sent confirm-signup mailer_not_configured']);
});

serverTest('with Resend live but no mailing address: the sign-in code and the signup confirmation both go', async () => {
  const h = await createHarness();
  const { calls, mailer } = resend({ mailingAddress: '' });
  h.ports.mailer = mailer;
  let lines = await captureLogs(async () => {
    assert.equal((await h.call('POST', '/api/auth/request-code', { body: { email: EMAIL }, ip: h.nextIp() })).status, 200);
    assert.equal((await h.call('POST', '/api/signup', { body: signupBody(), ip: h.nextIp() })).status, 200);
  });
  assert.equal(calls.length, 2);
  assert.match(calls[0].body.subject, /^Your Extern Insider code is \d{6}$/);
  assert.match(calls[1].body.subject, /Confirm your email/);
  for (const call of calls) assert.doesNotMatch(call.body.text, /Mailing address:/);
  assert.deepEqual(lines, []);

  // A Resend outage: 503, and the log has the status, no key and no address.
  h.ports.mailer = resend({ status: 500 }).mailer;
  lines = await captureLogs(async () => {
    assert.equal((await h.call('POST', '/api/auth/request-code', { body: { email: 'x@example.test' }, ip: h.nextIp() })).status, 503);
  });
  assert.deepEqual(lines, ['mail not sent sign-in-code provider_rejected 500']);
});

/** The token from the newest confirmation email's link. */
const confirmToken = (h, email = EMAIL) => new URL(h.mailer.messages.findLast((m) => m.to === email && m.template === 'confirm-signup').data.confirmUrl).searchParams.get('t');

serverTest('the first confirm sends one welcome email with the same unsubscribe links; opening the link again sends no second one', async () => {
  const h = await createHarness();
  await h.call('POST', '/api/signup', { body: signupBody(), ip: h.nextIp() });
  assert.deepEqual(h.mailer.messages.map((m) => m.template), ['confirm-signup'], 'nothing but the confirmation before confirming');
  const token = confirmToken(h);
  assert.equal((await h.call('POST', '/api/signup/confirm', { body: { token } })).status, 200);
  const welcomes = h.mailer.messages.filter((m) => m.template === 'welcome');
  assert.equal(welcomes.length, 1);
  const [welcome] = welcomes;
  const confirmation = h.mailer.messages[0];
  assert.equal(welcome.to, EMAIL);
  assert.equal(welcome.data.trackerUrl, SITE_URL);
  assert.equal(welcome.data.unsubscribeUrl, confirmation.data.unsubscribeUrl);
  assert.equal(welcome.data.oneClickUrl, `${SITE_URL}/api/unsubscribe?t=${new URL(confirmation.data.unsubscribeUrl).searchParams.get('t')}`);
  assert.equal(welcome.headers['List-Unsubscribe'], `<${welcome.data.oneClickUrl}>`);

  h.clock.advance(60);
  assert.equal((await h.call('POST', '/api/signup/confirm', { body: { token } })).status, 200);
  assert.equal(h.mailer.messages.filter((m) => m.template === 'welcome').length, 1);
});

serverTest('a welcome that cannot be sent is logged, and the confirm still stands', async () => {
  const h = await createHarness();
  await h.call('POST', '/api/signup', { body: signupBody(), ip: h.nextIp() });
  const token = confirmToken(h);
  h.ports.mailer = unconfiguredMailer;
  const lines = await captureLogs(async () => {
    const reply = await h.call('POST', '/api/signup/confirm', { body: { token } });
    assert.equal(reply.status, 200);
    assert.deepEqual(reply.body, { ok: true, email: EMAIL });
  });
  assert.deepEqual(lines, ['mail not sent welcome mailer_not_configured']);
  assert.equal((await h.store.first('SELECT status FROM subscribers WHERE email = ?1', EMAIL)).status, 'confirmed');
});

serverTest('the confirmation link works for 7 days and not after', async () => {
  const h = await createHarness();
  await h.call('POST', '/api/signup', { body: signupBody(), ip: h.nextIp() });
  h.clock.advance(7 * 86400 + 1);
  const late = await h.call('POST', '/api/signup/confirm', { body: { token: confirmToken(h) } });
  assert.equal(late.status, 400);
  assert.deepEqual(late.body, { error: 'invalid_token' });
  assert.equal((await h.store.first('SELECT status FROM subscribers WHERE email = ?1', EMAIL)).status, 'pending');
  assert.equal(h.mailer.messages.filter((m) => m.template === 'welcome').length, 0);

  // Signing up again sends a fresh link, which works until its own 7 days are up.
  await h.call('POST', '/api/signup', { body: signupBody(), ip: h.nextIp() });
  h.clock.advance(7 * 86400 - 1);
  assert.equal((await h.call('POST', '/api/signup/confirm', { body: { token: confirmToken(h) } })).status, 200);
});
