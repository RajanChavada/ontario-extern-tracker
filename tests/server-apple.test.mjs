// App purchases through the handlers: proof by signed transaction, linking to an email, and Apple's refund notices.
// The verifier is the real one. It trusts a throwaway root made for each harness.
import assert from 'node:assert/strict';
import { contract } from '../server/contract.js';
import { appleDecision, appleExternalId, appleProblem } from '../server/domain/appleEvents.js';
import { createHarness, serverTest, START } from './helpers/harness.mjs';
import { createTestAppleCa } from './helpers/testAppleCa.mjs';

const APPLE_HEADER = 'X-EI-Apple-Transaction';
const withTx = (jws) => ({ headers: { [APPLE_HEADER]: jws } });
const link = (h, user, jws) => h.call('POST', '/api/apple/link', { bearer: user.token, body: { signedTransaction: jws } });
const entitlement = async (h, options) => (await h.call('GET', '/api/entitlement', options)).body;
const questions = async (h, options) => (await h.call('GET', '/api/questions', options)).body;

serverTest('a signed transaction alone opens the full sets, with no account and no write', async () => {
  const h = await createHarness();
  const jws = await h.appleTransaction('tx_1');
  assert.deepEqual(await entitlement(h, withTx(jws)), { signedIn: false, hasPass: true, refunded: false });
  assert.equal((await questions(h, withTx(jws))).access, 'full');
  assert.equal(await h.count('entitlements'), 0, 'a read writes no purchase row');
  assert.equal(await h.count('accounts'), 0);
});

serverTest('a transaction that is not ours, or not signed by the trusted chain, opens nothing', async () => {
  const h = await createHarness();
  const stranger = await createTestAppleCa({ now: START });
  const good = await h.appleTransaction('tx_1');
  const cases = {
    'another app': await h.appleTransaction('tx_1', { bundleId: 'com.example.other' }),
    'another product': await h.appleTransaction('tx_1', { productId: `${contract.apple.bundleId}.other` }),
    'an Xcode test purchase': await h.appleTransaction('tx_1', { environment: 'Xcode' }),
    'no transaction id': await h.appleTransaction(undefined),
    'signed by another chain': await stranger.signTransaction({ bundleId: contract.apple.bundleId, productId: contract.pass.appleProductId, originalTransactionId: 'tx_1', environment: 'Production' }),
    'a changed payload': good.split('.').map((part, i) => (i === 1 ? part.slice(0, -2) + 'AA' : part)).join('.'),
    junk: 'not.a.jws',
  };
  const user = await h.signIn('app@example.test', 'ios');
  for (const [name, jws] of Object.entries(cases)) {
    assert.deepEqual(await entitlement(h, withTx(jws)), { signedIn: false, hasPass: false, refunded: false }, name);
    assert.equal((await questions(h, withTx(jws))).access, 'sample', name);
    const linked = await link(h, user, jws);
    assert.equal(linked.status, 400, name);
    assert.deepEqual(linked.body, { error: 'invalid_transaction' }, name);
  }
  assert.equal(await h.count('entitlements'), 0);
});

serverTest('linking gives the purchase to the signed-in email, and repeating the link changes nothing', async () => {
  const h = await createHarness();
  assert.equal((await h.call('POST', '/api/apple/link', { body: { signedTransaction: await h.appleTransaction('tx_1') } })).status, 401);
  const user = await h.signIn('app@example.test', 'ios');
  const jws = await h.appleTransaction('tx_1');
  const first = await link(h, user, jws);
  assert.equal(first.status, 200);
  assert.deepEqual(first.body, { active: true });
  const row = await h.entitlementRow('apple', 'tx_1');
  assert.deepEqual(row, { source: 'apple', external_id: 'tx_1', account_id: user.id, granted_at: START, revoked_at: null, revoke_reason: null });
  h.clock.advance(60);
  assert.deepEqual((await link(h, user, jws)).body, { active: true });
  assert.deepEqual(await h.entitlementRow('apple', 'tx_1'), row);
  // The pass now follows the email: a website session with no transaction holds it.
  const web = await h.signIn('app@example.test', 'web');
  assert.equal(web.hasPass, true);
  // The transaction may also ride in the header instead of the body.
  const byHeader = await h.call('POST', '/api/apple/link', { bearer: user.token, body: {}, ...withTx(jws) });
  assert.deepEqual(byHeader.body, { active: true });
});

serverTest('a second account linking the same purchase gets 409, and 200 after the first account is deleted', async () => {
  const h = await createHarness();
  const a = await h.signIn('a@example.test', 'ios');
  const b = await h.signIn('b@example.test', 'ios');
  const jws = await h.appleTransaction('tx_1');
  assert.equal((await link(h, a, jws)).status, 200);
  const refused = await link(h, b, jws);
  assert.equal(refused.status, 409);
  assert.deepEqual(refused.body, { error: 'already_linked' });
  assert.equal((await h.entitlementRow('apple', 'tx_1')).account_id, a.id, 'the first owner keeps it');
  assert.equal((await entitlement(h, { bearer: b.token })).hasPass, false);

  assert.equal((await h.call('POST', '/api/account/delete', { bearer: a.token, body: {} })).status, 200);
  const freed = await h.entitlementRow('apple', 'tx_1');
  assert.equal(freed.account_id, null);
  assert.equal(freed.granted_at, START, 'the purchase row stays');
  assert.equal((await entitlement(h, withTx(jws))).hasPass, true, 'it still works on the phone that bought it');

  const moved = await link(h, b, jws);
  assert.equal(moved.status, 200);
  assert.deepEqual(moved.body, { active: true });
  assert.equal((await h.entitlementRow('apple', 'tx_1')).account_id, b.id);
  assert.equal((await entitlement(h, { bearer: b.token })).hasPass, true);
  // The first email signs in again: the Apple purchase did not come back to it.
  assert.equal((await h.signIn('a@example.test', 'ios')).hasPass, false);
});

serverTest('REFUND before link, then link with the old transaction: active is false, and a replay with no account gets the sample', async () => {
  const h = await createHarness();
  const old = await h.appleTransaction('tx_1'); // signed before the refund, so it carries no revocationDate
  assert.equal((await entitlement(h, withTx(old))).hasPass, true);

  const note = await h.appleNotification('REFUND', 'tx_1', { transaction: { revocationDate: (START + 5) * 1000 } });
  assert.equal(note.status, 200);
  assert.deepEqual(note.body, { received: true });
  assert.deepEqual(await h.entitlementRow('apple', 'tx_1'), { source: 'apple', external_id: 'tx_1', account_id: null, granted_at: null, revoked_at: START + 5, revoke_reason: 'refund' });

  assert.deepEqual(await entitlement(h, withTx(old)), { signedIn: false, hasPass: false, refunded: true });
  const replay = await questions(h, withTx(old));
  assert.equal(replay.access, 'sample');
  assert.ok(!JSON.stringify(replay).includes('LOCKED'));

  const user = await h.signIn('late@example.test', 'ios');
  const linked = await link(h, user, old);
  assert.equal(linked.status, 200);
  assert.deepEqual(linked.body, { active: false });
  const row = await h.entitlementRow('apple', 'tx_1');
  assert.equal(row.account_id, user.id, 'the revoked row gains its owner');
  assert.equal(row.revoked_at, START + 5);
  assert.deepEqual(await entitlement(h, { bearer: user.token }), { signedIn: true, email: 'late@example.test', hasPass: false, refunded: true });
});

serverTest('a transaction that carries its own revocationDate never opens anything, and linking it records the refund', async () => {
  const h = await createHarness();
  const revoked = await h.appleTransaction('tx_1', { revocationDate: (START - 100) * 1000 });
  assert.deepEqual(await entitlement(h, withTx(revoked)), { signedIn: false, hasPass: false, refunded: true });
  assert.equal((await questions(h, withTx(revoked))).access, 'sample');
  const user = await h.signIn('app@example.test', 'ios');
  assert.deepEqual((await link(h, user, revoked)).body, { active: false });
  assert.deepEqual(await h.entitlementRow('apple', 'tx_1'), { source: 'apple', external_id: 'tx_1', account_id: user.id, granted_at: START, revoked_at: START - 100, revoke_reason: 'refund' });
});

serverTest('REFUND and REVOKE end a linked pass, and a replayed notification has one effect', async () => {
  for (const [type, reason] of [['REFUND', 'refund'], ['REVOKE', 'revoke']]) {
    const h = await createHarness();
    const user = await h.signIn('app@example.test', 'ios');
    const jws = await h.appleTransaction('tx_1');
    await link(h, user, jws);
    h.clock.advance(40);
    await h.appleNotification(type, 'tx_1', { notificationUUID: 'uuid-1', transaction: { revocationDate: (START + 30) * 1000 } });
    const row = await h.entitlementRow('apple', 'tx_1');
    assert.equal(row.revoke_reason, reason);
    assert.equal(row.revoked_at, START + 30, "Apple's own refund time is kept");
    h.clock.advance(40);
    assert.equal((await h.appleNotification(type, 'tx_1', { notificationUUID: 'uuid-1', transaction: { revocationDate: (START + 30) * 1000 } })).status, 200);
    assert.deepEqual(await h.entitlementRow('apple', 'tx_1'), row);
    assert.equal(await h.count('provider_events'), 1);
    assert.deepEqual(await entitlement(h, { bearer: user.token, ...withTx(jws) }), { signedIn: true, email: 'app@example.test', hasPass: false, refunded: true });
    // Linking again after the refund does not turn it back on.
    assert.deepEqual((await link(h, user, jws)).body, { active: false });
  }
});

serverTest('a refund notice with no revocationDate uses the time Apple signed it', async () => {
  const h = await createHarness();
  await h.appleNotification('REFUND', 'tx_1');
  assert.equal((await h.entitlementRow('apple', 'tx_1')).revoked_at, START);
});

serverTest('REFUND_REVERSED is stored and changes nothing, like every other notification type', async () => {
  const h = await createHarness();
  const user = await h.signIn('app@example.test', 'ios');
  const jws = await h.appleTransaction('tx_1');
  await link(h, user, jws);
  await h.appleNotification('REFUND', 'tx_1');
  const refunded = await h.entitlementRow('apple', 'tx_1');

  for (const type of ['REFUND_REVERSED', 'DID_RENEW', 'ONE_TIME_CHARGE', 'TEST']) {
    assert.equal((await h.appleNotification(type, 'tx_1')).status, 200, type);
  }
  assert.deepEqual(await h.entitlementRow('apple', 'tx_1'), refunded);
  assert.equal((await entitlement(h, { bearer: user.token })).hasPass, false);
  const receipt = await h.store.first("SELECT * FROM provider_events WHERE type = 'REFUND_REVERSED'");
  assert.equal(receipt.outcome, 'ignore');
  assert.equal(receipt.external_id, 'tx_1');
  assert.equal(await h.count('provider_events'), 5);

  // The same types on a live purchase leave it live.
  const live = await createHarness();
  const jws2 = await live.appleTransaction('tx_2');
  for (const type of ['REFUND_REVERSED', 'ONE_TIME_CHARGE']) await live.appleNotification(type, 'tx_2');
  assert.equal(await live.count('entitlements'), 0);
  assert.equal((await entitlement(live, withTx(jws2))).hasPass, true);
});

serverTest('a notification that Apple did not sign is a 400 and changes nothing', async () => {
  const h = await createHarness();
  const stranger = await createTestAppleCa({ now: START });
  const forged = await stranger.signNotification({
    notificationType: 'REFUND', notificationUUID: 'uuid-x',
    transaction: { bundleId: contract.apple.bundleId, productId: contract.pass.appleProductId, originalTransactionId: 'tx_1', environment: 'Production' },
  });
  for (const body of [{ signedPayload: forged }, { signedPayload: 'junk' }, { signedPayload: 42 }, {}]) {
    const reply = await h.call('POST', '/api/apple/notifications', { body });
    assert.equal(reply.status, 400);
    assert.deepEqual(reply.body, { error: 'invalid_payload' });
  }
  assert.equal(await h.count('entitlements'), 0);
  assert.equal(await h.count('provider_events'), 0);
});

serverTest('a refund notice for another app or product is stored and revokes nothing', async () => {
  const h = await createHarness();
  await h.appleNotification('REFUND', 'tx_1', { transaction: { bundleId: 'com.example.other' } });
  await h.appleNotification('REFUND', 'tx_1', { transaction: { productId: 'com.example.other.thing' } });
  assert.equal(await h.count('entitlements'), 0);
  assert.deepEqual(await h.store.all('SELECT outcome, external_id FROM provider_events'), [{ outcome: 'ignore', external_id: null }, { outcome: 'ignore', external_id: null }]);
});

serverTest('Sandbox purchases are accepted and kept apart from real ones by a prefix', async () => {
  const h = await createHarness();
  const user = await h.signIn('review@example.test', 'ios');
  const sandbox = await h.appleTransaction('tx_1', { environment: 'Sandbox' });
  const real = await h.appleTransaction('tx_1');
  assert.deepEqual((await link(h, user, sandbox)).body, { active: true });
  assert.notEqual(await h.entitlementRow('apple', 'sandbox:tx_1'), null);
  assert.equal(await h.entitlementRow('apple', 'tx_1'), null);
  // A refund of the Sandbox purchase does not touch a real purchase with the same number.
  await h.appleNotification('REFUND', 'tx_1', { transaction: { environment: 'Sandbox' } });
  assert.equal((await entitlement(h, withTx(sandbox))).hasPass, false);
  assert.equal((await entitlement(h, withTx(real))).hasPass, true);
});

serverTest('an expired Apple certificate stops a transaction from opening anything', async () => {
  const h = await createHarness();
  const jws = await h.appleTransaction('tx_1');
  assert.equal((await entitlement(h, withTx(jws))).hasPass, true);
  h.clock.advance(366 * 86400);
  assert.deepEqual(await entitlement(h, withTx(jws)), { signedIn: false, hasPass: false, refunded: false });
});

serverTest('linking is rate limited per account', async () => {
  const h = await createHarness();
  const user = await h.signIn('app@example.test', 'ios');
  const jws = await h.appleTransaction('tx_1');
  for (let i = 0; i < 10; i++) assert.equal((await link(h, user, jws)).status, 200);
  assert.equal((await link(h, user, jws)).status, 429);
});

serverTest('the pure Apple rules: which row, what is ours, and what a notice does', () => {
  const config = { appleBundleId: 'b', appleProductId: 'p' };
  const tx = { bundleId: 'b', productId: 'p', originalTransactionId: '9', environment: 'Production' };
  assert.equal(appleExternalId(tx), '9');
  assert.equal(appleExternalId({ ...tx, environment: 'Sandbox' }), 'sandbox:9');
  assert.equal(appleProblem(tx, config), null);
  assert.equal(appleProblem({ ...tx, bundleId: 'x' }, config), 'wrong_bundle');
  assert.equal(appleProblem({ ...tx, productId: 'x' }, config), 'wrong_product');
  assert.equal(appleProblem({ ...tx, environment: 'Xcode' }, config), 'unknown_environment');
  assert.equal(appleProblem({ ...tx, originalTransactionId: '' }, config), 'no_transaction_id');
  const note = (notificationType, transaction = tx) => ({ notificationType, notificationUUID: 'u', signedDate: 7000, transaction });
  assert.deepEqual(appleDecision(note('REFUND'), config), { kind: 'revoke', externalId: '9', reason: 'refund', at: 7 });
  assert.deepEqual(appleDecision(note('REVOKE', { ...tx, revocationDate: 3999 }), config), { kind: 'revoke', externalId: '9', reason: 'revoke', at: 3 });
  assert.deepEqual(appleDecision(note('REFUND_REVERSED'), config), { kind: 'ignore', externalId: '9' });
  assert.deepEqual(appleDecision(note('REFUND', null), config), { kind: 'ignore', externalId: null });
});
