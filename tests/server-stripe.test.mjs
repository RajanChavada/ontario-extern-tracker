// Web purchases: starting a checkout, the real Stripe adapter against a local fake, and the webhook.
import assert from 'node:assert/strict';
import { contract } from '../server/contract.js';
import { stripeDecision, stripeSignatureOk } from '../server/domain/stripeEvents.js';
import { createStripe } from '../server/ports/stripe.js';
import { startFakeStripeServer } from './helpers/fakeStripeServer.mjs';
import { createHarness, randomHex, serverTest, SITE_URL, START, stripeSignature } from './helpers/harness.mjs';

const EMAIL = 'buyer@example.test';
const pass = async (h, user) => (await h.call('GET', '/api/entitlement', { cookie: user.cookie })).body;
const refund = (paymentIntent, refunded = true) => ({ id: `ch_${paymentIntent}`, payment_intent: paymentIntent, refunded, amount_refunded: refunded ? 999 : 300 });

// ---- starting a checkout

serverTest('checkout needs a session, asks Stripe for one session for this account, and writes no entitlement', async () => {
  const h = await createHarness();
  assert.equal((await h.call('POST', '/api/checkout', { body: {} })).status, 401);
  const user = await h.signIn(EMAIL);
  const reply = await h.call('POST', '/api/checkout', { cookie: user.cookie, origin: SITE_URL, body: {} });
  assert.equal(reply.status, 200);
  assert.deepEqual(reply.body, { url: 'https://checkout.example.test/pay/cs_fake_1' });
  assert.deepEqual(h.stripe.calls[0].params, {
    priceId: contract.pass.stripeTestPriceId,
    clientReferenceId: user.id,
    customerEmail: EMAIL,
    metadataApp: 'extern-insider',
    successUrl: `${SITE_URL}/pass/active`,
    cancelUrl: `${SITE_URL}/pass`,
  });
  assert.equal(await h.count('entitlements'), 0, 'only the webhook writes the pass');
  assert.equal((await pass(h, user)).hasPass, false);
});

serverTest('a second checkout while a session is still open returns the same URL and does not call Stripe again', async () => {
  const h = await createHarness();
  const user = await h.signIn(EMAIL);
  const first = await h.call('POST', '/api/checkout', { cookie: user.cookie, body: {} });
  assert.equal(first.status, 200);
  h.clock.advance(15 * 60); // a late webhook can take longer than the old 10-minute key
  const again = await h.call('POST', '/api/checkout', { cookie: user.cookie, body: {} });
  assert.equal(again.status, 200);
  assert.deepEqual(again.body, first.body);
  assert.equal(h.stripe.calls.length, 1);
  assert.ok(h.stripe.calls[0].idempotencyKey.includes(user.id));
  const other = await h.signIn('other@example.test');
  const otherReply = await h.call('POST', '/api/checkout', { cookie: other.cookie, body: {} });
  assert.equal(otherReply.status, 200);
  assert.notEqual(otherReply.body.url, first.body.url, 'another account never shares a session');
  assert.equal(h.stripe.calls.length, 2);
});

serverTest('a new checkout is allowed once the remembered session expires', async () => {
  const h = await createHarness();
  const user = await h.signIn(EMAIL);
  const first = await h.call('POST', '/api/checkout', { cookie: user.cookie, body: {} });
  h.clock.advance(24 * 60 * 60);
  const next = await h.call('POST', '/api/checkout', { cookie: user.cookie, body: {} });
  assert.equal(next.status, 200);
  assert.notEqual(next.body.url, first.body.url);
  assert.equal(h.stripe.calls.length, 2);
  assert.notEqual(h.stripe.calls[0].idempotencyKey, h.stripe.calls[1].idempotencyKey);
});

serverTest('checkout refuses an account that already holds the pass, and is rate limited', async () => {
  const h = await createHarness();
  const user = await h.signIn(EMAIL);
  await h.stripeEvent('checkout.session.completed', h.paidSession(user.id, 'pi_1'));
  const again = await h.call('POST', '/api/checkout', { cookie: user.cookie, body: {} });
  assert.equal(again.status, 409);
  assert.deepEqual(again.body, { error: 'already_active' });
  assert.equal(h.stripe.calls.length, 0);

  const other = await h.signIn('other@example.test');
  for (let i = 0; i < 10; i++) assert.equal((await h.call('POST', '/api/checkout', { cookie: other.cookie, body: {} })).status, 200);
  assert.equal((await h.call('POST', '/api/checkout', { cookie: other.cookie, body: {} })).status, 429);
});

serverTest('checkout answers 502 when Stripe fails and 500 when no key is set, with no detail', async () => {
  const h = await createHarness();
  const user = await h.signIn(EMAIL);
  h.stripe.fail = true;
  const logged = [];
  const error = console.error;
  console.error = (...args) => logged.push(args.map(String).join(' '));
  let down;
  try {
    down = await h.call('POST', '/api/checkout', { cookie: user.cookie, body: {} });
  } finally {
    console.error = error;
  }
  assert.equal(down.status, 502);
  assert.equal(down.text, '{"error":"checkout_unavailable"}');
  assert.deepEqual(logged, ['checkout_unavailable unknown']);
  assert.ok(!logged.join(' ').includes(EMAIL) && !logged.join(' ').includes('fake stripe'));

  const noKey = await createHarness({ env: { STRIPE_SECRET_KEY: '' } });
  const user2 = await noKey.signIn(EMAIL);
  assert.equal((await noKey.call('POST', '/api/checkout', { cookie: user2.cookie, body: {} })).status, 500);
  assert.equal(noKey.stripe.calls.length, 0);
});

// ---- the real adapter, against a local fake of Stripe's API

serverTest('the Stripe adapter sends a one-time card payment for the price, the account and the idempotency key', async () => {
  const fake = await startFakeStripeServer();
  try {
    const secretKey = 'sk_' + 'test_' + randomHex(12);
    const stripe = createStripe({ secretKey, baseUrl: fake.url, fetch });
    const session = await stripe.createCheckoutSession({
      priceId: 'price_fake_123', clientReferenceId: 'a'.repeat(32), customerEmail: EMAIL, metadataApp: 'extern-insider',
      successUrl: `${SITE_URL}/pass/active`, cancelUrl: `${SITE_URL}/pass`,
    }, 'idem-key-1');
    assert.deepEqual(session, { id: 'cs_fake_local_1', url: 'https://checkout.example.test/c/pay/cs_fake_local_1' });
    assert.equal(fake.requests.length, 1);
    const [sent] = fake.requests;
    assert.deepEqual(sent.form, {
      mode: 'payment',
      'line_items[0][price]': 'price_fake_123',
      'line_items[0][quantity]': '1',
      client_reference_id: 'a'.repeat(32),
      customer_email: EMAIL,
      'metadata[app]': 'extern-insider',
      'allowed_payment_method_types[0]': 'card',
      success_url: `${SITE_URL}/pass/active`,
      cancel_url: `${SITE_URL}/pass`,
    });
    assert.equal(sent.authorization, `Bearer ${secretKey}`);
    assert.equal(sent.idempotencyKey, 'idem-key-1');
    assert.equal(sent.contentType, 'application/x-www-form-urlencoded');

    // Stripe's error body can repeat the email. The adapter's error must not, and should still carry the type for logs.
    fake.respondWith(400, { error: { type: 'invalid_request_error', param: 'payment_method_types', message: `Invalid email address: ${EMAIL}` } });
    await assert.rejects(stripe.createCheckoutSession({ priceId: 'p', clientReferenceId: 'c', customerEmail: EMAIL, metadataApp: 'm', successUrl: 's', cancelUrl: 'c' }, 'k'),
      (err) => {
        assert.equal(err.message, 'stripe_checkout_failed');
        assert.ok(!err.message.includes(EMAIL) && !String(err.stack).includes(EMAIL));
        assert.equal(err.stripeErrorType, 'invalid_request_error');
        assert.equal(err.stripeErrorParam, 'payment_method_types');
        assert.equal(err.stripeHttpStatus, 400);
        return true;
      });
    fake.respondWith(200, { id: 'cs_fake_no_url' });
    await assert.rejects(stripe.createCheckoutSession({ priceId: 'p', clientReferenceId: 'c', customerEmail: EMAIL, metadataApp: 'm', successUrl: 's', cancelUrl: 'c' }, 'k'),
      (err) => err.message === 'stripe_checkout_failed' && err.stripeErrorType === undefined && err.stripeHttpStatus === 200);
  } finally {
    await fake.close();
  }
});

serverTest('the checkout route works end to end over the real adapter', async () => {
  const fake = await startFakeStripeServer();
  try {
    const h = await createHarness();
    // The route hides why Stripe failed, so keep the network error here and show it if the assertion below fails.
    const networkErrors = [];
    const recordingFetch = (...args) => fetch(...args).catch((err) => { networkErrors.push(`${err.message} ${err.cause?.code ?? ''}`.trim()); throw err; });
    h.ports.stripe = createStripe({ secretKey: h.env.STRIPE_SECRET_KEY, baseUrl: fake.url, fetch: recordingFetch });
    const user = await h.signIn(EMAIL);
    const reply = await h.call('POST', '/api/checkout', { cookie: user.cookie, body: {} });
    assert.deepEqual(reply.body, { url: 'https://checkout.example.test/c/pay/cs_fake_local_1' }, `fake Stripe at ${fake.url} saw ${fake.requests.length} request(s); fetch errors: ${networkErrors.join('; ') || 'none'}`);
    assert.equal(fake.requests[0].form.client_reference_id, user.id);
    assert.equal(fake.requests[0].form.mode, 'payment');
    assert.equal(fake.requests[0].idempotencyKey, `ei-checkout-v2-${user.id}-${Math.floor(START / (24 * 60 * 60))}`);
    fake.respondWith(400, { error: { type: 'invalid_request_error', param: 'payment_method_types', message: `Invalid email address: ${EMAIL}` } });
    h.clock.advance(24 * 60 * 60);
    const logged = [];
    const error = console.error;
    console.error = (...args) => logged.push(args.map(String).join(' '));
    let failed;
    try {
      failed = await h.call('POST', '/api/checkout', { cookie: user.cookie, body: {} });
    } finally {
      console.error = error;
    }
    assert.equal(failed.status, 502);
    assert.equal(failed.text, '{"error":"checkout_unavailable"}');
    assert.deepEqual(logged, ['checkout_unavailable invalid_request_error payment_method_types 400']);
    assert.ok(!logged.join(' ').includes(EMAIL) && !JSON.stringify(failed).includes(EMAIL));
  } finally {
    await fake.close();
  }
});

// ---- the webhook

serverTest('a paid checkout turns the pass on, and a full refund turns it off', async () => {
  const h = await createHarness();
  const user = await h.signIn(EMAIL);
  const paid = await h.stripeEvent('checkout.session.completed', h.paidSession(user.id, 'pi_1'));
  assert.equal(paid.status, 200);
  assert.deepEqual(paid.body, { received: true });
  assert.deepEqual(await pass(h, user), { signedIn: true, email: EMAIL, hasPass: true, refunded: false });
  assert.deepEqual(await h.entitlementRow('stripe', 'pi_1'), { source: 'stripe', external_id: 'pi_1', account_id: user.id, granted_at: START, revoked_at: null, revoke_reason: null });

  h.clock.advance(50);
  assert.equal((await h.stripeEvent('charge.refunded', refund('pi_1'))).status, 200);
  assert.deepEqual(await pass(h, user), { signedIn: true, email: EMAIL, hasPass: false, refunded: true });
  assert.deepEqual(await h.entitlementRow('stripe', 'pi_1'), { source: 'stripe', external_id: 'pi_1', account_id: user.id, granted_at: START, revoked_at: START + 50, revoke_reason: 'refund' });
});

serverTest('a refund that arrives before the purchase still ends with the pass off', async () => {
  const h = await createHarness();
  const user = await h.signIn(EMAIL);
  assert.equal((await h.stripeEvent('charge.refunded', refund('pi_1'))).status, 200);
  assert.deepEqual(await h.entitlementRow('stripe', 'pi_1'), { source: 'stripe', external_id: 'pi_1', account_id: null, granted_at: null, revoked_at: START, revoke_reason: 'refund' });
  h.clock.advance(10);
  assert.equal((await h.stripeEvent('checkout.session.completed', h.paidSession(user.id, 'pi_1'))).status, 200);
  assert.deepEqual(await h.entitlementRow('stripe', 'pi_1'), { source: 'stripe', external_id: 'pi_1', account_id: user.id, granted_at: START + 10, revoked_at: START, revoke_reason: 'refund' });
  assert.deepEqual(await pass(h, user), { signedIn: true, email: EMAIL, hasPass: false, refunded: true });
});

serverTest('a replayed event has one effect, and a replayed "paid" after a refund does not turn the pass on', async () => {
  const h = await createHarness();
  const user = await h.signIn(EMAIL);
  const session = h.paidSession(user.id, 'pi_1');
  await h.stripeEvent('checkout.session.completed', session, { id: 'evt_paid' });
  const before = await h.entitlementRow('stripe', 'pi_1');
  h.clock.advance(30);
  assert.equal((await h.stripeEvent('checkout.session.completed', session, { id: 'evt_paid' })).status, 200);
  assert.deepEqual(await h.entitlementRow('stripe', 'pi_1'), before);
  assert.equal(await h.count('provider_events'), 1);
  assert.equal(await h.count('entitlements'), 1);

  await h.stripeEvent('charge.refunded', refund('pi_1'), { id: 'evt_refund' });
  const refunded = await h.entitlementRow('stripe', 'pi_1');
  h.clock.advance(30);
  await h.stripeEvent('charge.refunded', refund('pi_1'), { id: 'evt_refund' });
  await h.stripeEvent('checkout.session.completed', session, { id: 'evt_paid' }); // the same event again
  await h.stripeEvent('checkout.session.completed', session, { id: 'evt_paid_again' }); // and under a new id
  assert.deepEqual(await h.entitlementRow('stripe', 'pi_1'), refunded);
  assert.equal((await pass(h, user)).hasPass, false);
  assert.equal(await h.count('provider_events'), 3);
});

serverTest('a dispute ends the pass, and a later refund keeps the first reason', async () => {
  const h = await createHarness();
  const user = await h.signIn(EMAIL);
  await h.stripeEvent('checkout.session.completed', h.paidSession(user.id, 'pi_1'));
  h.clock.advance(5);
  await h.stripeEvent('charge.dispute.created', { id: 'dp_1', payment_intent: 'pi_1' });
  h.clock.advance(5);
  await h.stripeEvent('charge.refunded', refund('pi_1'));
  const row = await h.entitlementRow('stripe', 'pi_1');
  assert.equal(row.revoke_reason, 'dispute');
  assert.equal(row.revoked_at, START + 5);
  assert.equal((await pass(h, user)).hasPass, false);
});

serverTest('a partial refund changes nothing', async () => {
  const h = await createHarness();
  const user = await h.signIn(EMAIL);
  await h.stripeEvent('checkout.session.completed', h.paidSession(user.id, 'pi_1'));
  const before = await h.entitlementRow('stripe', 'pi_1');
  assert.equal((await h.stripeEvent('charge.refunded', refund('pi_1', false))).status, 200);
  assert.deepEqual(await h.entitlementRow('stripe', 'pi_1'), before);
  assert.deepEqual(await pass(h, user), { signedIn: true, email: EMAIL, hasPass: true, refunded: false });
  assert.equal((await h.store.first("SELECT outcome FROM provider_events WHERE type = 'charge.refunded'")).outcome, 'ignore');
});

serverTest('a bad signature is a 400 and changes nothing', async () => {
  const h = await createHarness();
  const user = await h.signIn(EMAIL);
  const session = h.paidSession(user.id, 'pi_1');
  const raw = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', data: { object: session } });
  const good = await stripeSignature(raw, h.env.STRIPE_WEBHOOK_SECRET, START);
  const post = (headers, body = raw) => h.call('POST', '/api/stripe/webhook', { body, headers });
  const attempts = {
    'no header': {},
    'another secret': { 'stripe-signature': await stripeSignature(raw, 'wh' + 'sec_' + randomHex(16), START) },
    'a changed digest': { 'stripe-signature': good.replace(/.$/, (c) => (c === '0' ? '1' : '0')) },
    'too old': { 'stripe-signature': await stripeSignature(raw, h.env.STRIPE_WEBHOOK_SECRET, START - 301) },
    'from the future': { 'stripe-signature': await stripeSignature(raw, h.env.STRIPE_WEBHOOK_SECRET, START + 301) },
    'no timestamp': { 'stripe-signature': good.replace(/^t=\d+,/, '') },
    'junk': { 'stripe-signature': 'junk' },
  };
  for (const [name, headers] of Object.entries(attempts)) {
    const reply = await post(headers);
    assert.equal(reply.status, 400, name);
    assert.deepEqual(reply.body, { error: 'invalid_signature' }, name);
  }
  // A good signature over a different body does not cover this one.
  assert.equal((await post({ 'stripe-signature': good }, raw.replace('pi_1', 'pi_2'))).status, 400);
  assert.equal(await h.count('entitlements'), 0);
  assert.equal(await h.count('provider_events'), 0);
  assert.equal((await pass(h, user)).hasPass, false);
  assert.equal((await post({ 'stripe-signature': good })).status, 200, 'the untouched event is accepted');
  assert.equal((await pass(h, user)).hasPass, true);
});

serverTest('a session that is not ours changes nothing: wrong metadata.app, unpaid, wrong mode, bad account id', async () => {
  const h = await createHarness();
  const user = await h.signIn(EMAIL);
  const notOurs = {
    'wrong metadata.app': h.paidSession(user.id, 'pi_a', { metadata: { app: 'elp-ready' } }),
    'no metadata': h.paidSession(user.id, 'pi_b', { metadata: undefined }),
    unpaid: h.paidSession(user.id, 'pi_c', { payment_status: 'unpaid' }),
    'a subscription': h.paidSession(user.id, 'pi_d', { mode: 'subscription' }),
    'an email as the reference': h.paidSession(EMAIL, 'pi_e'),
    'no reference': h.paidSession(undefined, 'pi_f'),
    'no payment intent': h.paidSession(user.id, undefined),
  };
  for (const [name, session] of Object.entries(notOurs)) {
    const reply = await h.stripeEvent('checkout.session.completed', session);
    assert.equal(reply.status, 200, name);
    assert.deepEqual(reply.body, { received: true }, name);
  }
  assert.equal((await h.stripeEvent('payment_intent.succeeded', { id: 'pi_g' })).status, 200);
  assert.equal(await h.count('entitlements'), 0);
  assert.equal((await pass(h, user)).hasPass, false);
  const outcomes = await h.store.all('SELECT DISTINCT outcome FROM provider_events');
  assert.deepEqual(outcomes, [{ outcome: 'ignore' }]);
  assert.equal(await h.count('provider_events'), 8, 'every verified event leaves a receipt');
});

serverTest('the webhook grants to client_reference_id and never reads the email Stripe holds', async () => {
  const h = await createHarness();
  const buyer = await h.signIn(EMAIL);
  const other = await h.signIn('other@example.test');
  await h.stripeEvent('checkout.session.completed', h.paidSession(buyer.id, 'pi_1', { customer_email: 'other@example.test', customer_details: { email: 'other@example.test' } }));
  assert.equal((await pass(h, buyer)).hasPass, true);
  assert.equal((await pass(h, other)).hasPass, false);
  const stored = JSON.stringify([await h.store.all('SELECT * FROM provider_events'), await h.store.all('SELECT * FROM entitlements')]);
  assert.ok(!stored.includes('@'), 'no email is kept with the purchase or the receipt');
});

serverTest('delete the account, then a refund arrives: no error and the row is revoked', async () => {
  const h = await createHarness();
  const user = await h.signIn(EMAIL);
  await h.stripeEvent('checkout.session.completed', h.paidSession(user.id, 'pi_1'));
  assert.equal((await h.call('POST', '/api/account/delete', { cookie: user.cookie, body: {} })).status, 200);
  h.clock.advance(20);
  const reply = await h.stripeEvent('charge.refunded', refund('pi_1'));
  assert.equal(reply.status, 200);
  const row = await h.entitlementRow('stripe', 'pi_1');
  assert.equal(row.revoked_at, START + 20);
  assert.equal(row.revoke_reason, 'refund');
  const back = await h.signIn(EMAIL);
  assert.equal(back.hasPass, false, 'the refunded pass does not come back');
});

serverTest('delete the account, sign in again with the same email before any refund: the pass is back', async () => {
  const h = await createHarness();
  const user = await h.signIn(EMAIL);
  await h.stripeEvent('checkout.session.completed', h.paidSession(user.id, 'pi_1'));
  await h.call('POST', '/api/account/delete', { cookie: user.cookie, body: {} });
  assert.equal(await h.count('accounts'), 0);
  assert.equal((await pass(h, user)).signedIn, false, 'the old session is gone');
  const back = await h.signIn(EMAIL);
  assert.equal(back.id, user.id);
  assert.equal(back.hasPass, true);
  assert.equal((await h.signIn('someone-else@example.test')).hasPass, false);
});

serverTest('the webhook answers 500 without its secret, 500 on a store error so Stripe retries, and 400 on a body that is not an event', async () => {
  const noSecret = await createHarness({ env: { STRIPE_WEBHOOK_SECRET: '' } });
  assert.equal((await noSecret.stripeEvent('charge.refunded', refund('pi_1'), { secret: 'x' })).status, 500);

  const h = await createHarness();
  for (const raw of ['not json', '{"type":"charge.refunded"}', '[]']) {
    const reply = await h.call('POST', '/api/stripe/webhook', { body: raw, headers: { 'stripe-signature': await stripeSignature(raw, h.env.STRIPE_WEBHOOK_SECRET, START) } });
    assert.equal(reply.status, 400, raw);
  }
  const original = h.ports.store.batch;
  h.ports.store.batch = async () => { throw new Error('database is down'); };
  const error = console.error;
  console.error = () => {};
  try {
    assert.equal((await h.stripeEvent('charge.refunded', refund('pi_1'))).status, 500);
  } finally {
    console.error = error;
    h.ports.store.batch = original;
  }
  assert.equal((await h.stripeEvent('charge.refunded', refund('pi_1'))).status, 200, 'the retry lands');
});

// ---- the pure rules behind the webhook

serverTest('stripeSignatureOk accepts one matching v1 among several, and nothing else', async () => {
  const secret = 'wh' + 'sec_' + randomHex(16);
  const raw = '{"id":"evt_1"}';
  const good = await stripeSignature(raw, secret, 1000);
  const digest = good.split('v1=')[1];
  assert.equal(await stripeSignatureOk(raw, good, secret, 1000), true);
  assert.equal(await stripeSignatureOk(raw, `t=1000,v1=${'0'.repeat(64)},v1=${digest}`, secret, 1300), true, 'a rolled secret sends two');
  assert.equal(await stripeSignatureOk(raw, `t=1000,v0=${digest}`, secret, 1000), false);
  assert.equal(await stripeSignatureOk(raw, good, secret, 1301), false);
  assert.equal(await stripeSignatureOk(raw + ' ', good, secret, 1000), false);
  assert.equal(await stripeSignatureOk(raw, good, '', 1000), false);
  assert.equal(await stripeSignatureOk(raw, null, secret, 1000), false);
});

serverTest('a second paid session for an account that already holds the pass is flagged and not granted', async () => {
  const h = await createHarness();
  const user = await h.signIn(EMAIL);
  assert.equal((await h.stripeEvent('checkout.session.completed', h.paidSession(user.id, 'pi_1'))).status, 200);
  assert.equal((await pass(h, user)).hasPass, true);
  assert.equal((await h.stripeEvent('checkout.session.completed', h.paidSession(user.id, 'pi_2'))).status, 200);
  assert.equal((await pass(h, user)).hasPass, true);
  assert.equal(await h.entitlementRow('stripe', 'pi_2'), null);
  assert.deepEqual(await h.store.first('SELECT source, external_id, account_id, reason FROM refund_flags'), {
    source: 'stripe', external_id: 'pi_2', account_id: user.id, reason: 'duplicate',
  });
  assert.equal((await h.store.first("SELECT outcome FROM provider_events WHERE external_id = 'pi_2'")).outcome, 'ignore');
  assert.equal((await h.call('POST', '/api/checkout', { cookie: user.cookie, body: {} })).status, 409);
});

serverTest('stripeDecision ignores a live event in preview and a test event in production', () => {
  const account = 'f'.repeat(32);
  const session = { mode: 'payment', payment_status: 'paid', metadata: { app: 'extern-insider' }, client_reference_id: account, payment_intent: 'pi_x' };
  const grant = { kind: 'grant', externalId: 'pi_x', accountId: account };
  const paid = (livemode) => ({ type: 'checkout.session.completed', livemode, data: { object: session } });
  assert.deepEqual(stripeDecision(paid(false), 'preview'), grant);
  assert.deepEqual(stripeDecision(paid(true), 'preview'), { kind: 'ignore', externalId: 'pi_x' });
  assert.deepEqual(stripeDecision(paid(true), 'production'), grant);
  assert.deepEqual(stripeDecision(paid(false), 'production'), { kind: 'ignore', externalId: 'pi_x' });
  assert.deepEqual(stripeDecision({ type: 'checkout.session.completed', data: { object: session } }, 'production'), { kind: 'ignore', externalId: 'pi_x' });
});

serverTest('the webhook ignores a live event in preview and a test event in production', async () => {
  const preview = await createHarness();
  const buyer = await preview.signIn(EMAIL);
  assert.equal((await preview.stripeEvent('checkout.session.completed', preview.paidSession(buyer.id, 'pi_live'), { livemode: true })).status, 200);
  assert.equal((await pass(preview, buyer)).hasPass, false);

  const prod = await createHarness({ env: { EI_ENV: 'production', EI_LAUNCH: '1', STRIPE_PRICE_ID: 'price_fake' } });
  const user = await prod.signIn(EMAIL);
  assert.equal((await prod.stripeEvent('checkout.session.completed', prod.paidSession(user.id, 'pi_test'), { livemode: false })).status, 200);
  assert.equal((await pass(prod, user)).hasPass, false);
  assert.equal((await prod.stripeEvent('checkout.session.completed', prod.paidSession(user.id, 'pi_live'))).status, 200);
  assert.equal((await pass(prod, user)).hasPass, true);
});

serverTest('stripeDecision reads an expanded payment intent and ignores what it does not know', () => {
  const account = 'f'.repeat(32);
  const session = { mode: 'payment', payment_status: 'paid', metadata: { app: 'extern-insider' }, client_reference_id: account, payment_intent: { id: 'pi_x' } };
  assert.deepEqual(stripeDecision({ type: 'checkout.session.completed', data: { object: session } }), { kind: 'grant', externalId: 'pi_x', accountId: account });
  assert.deepEqual(stripeDecision({ type: 'charge.refunded', data: { object: { payment_intent: 'pi_x', refunded: true } } }), { kind: 'revoke', externalId: 'pi_x', reason: 'refund' });
  assert.deepEqual(stripeDecision({ type: 'charge.dispute.created', data: { object: { payment_intent: 'pi_x' } } }), { kind: 'revoke', externalId: 'pi_x', reason: 'dispute' });
  assert.deepEqual(stripeDecision({ type: 'charge.dispute.closed', data: { object: { payment_intent: 'pi_x', status: 'won' } } }), { kind: 'ignore', externalId: 'pi_x' });
  assert.deepEqual(stripeDecision({ type: 'charge.refunded', data: { object: { refunded: true } } }), { kind: 'ignore', externalId: null });
  assert.deepEqual(stripeDecision({}), { kind: 'ignore', externalId: null });
});
