// The pass rule. First the three SQL statements on their own, in every order. Then the rule across both stores.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DETACH, GRANT, REVOKE, SELECT_BY_PURCHASE, deviceHolds, hasPass, toEntitlement } from '../server/domain/entitlement.js';
import { createHarness, serverTest, sqliteStore } from './helpers/harness.mjs';

const ACCOUNT = 'a'.repeat(32);
const OTHER = 'b'.repeat(32);
const grant = (account = ACCOUNT, at = 100) => ({ sql: GRANT, params: ['stripe', 'pi_1', account, at] });
const revoke = (reason = 'refund', at = 200) => ({ sql: REVOKE, params: ['stripe', 'pi_1', reason, at] });
const allRows = (store) => store.all('SELECT * FROM entitlements');

/** Every sequence of `length` picks from `choices`. */
function sequences(choices, length) {
  if (length === 0) return [[]];
  return sequences(choices, length - 1).flatMap((rest) => choices.map((c) => [...rest, c]));
}
/** Every ordering of `items`. */
function permutations(items) {
  if (items.length <= 1) return [items];
  return items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
}

serverTest('every order and repetition of a grant and a revoke ends in one identical row', async () => {
  const expected = { source: 'stripe', external_id: 'pi_1', account_id: ACCOUNT, granted_at: 100, revoked_at: 200, revoke_reason: 'refund' };
  let checked = 0;
  for (let length = 2; length <= 6; length++) {
    for (const order of sequences(['grant', 'revoke'], length)) {
      if (!order.includes('grant') || !order.includes('revoke')) continue;
      const statements = order.map((kind) => (kind === 'grant' ? grant() : revoke()));
      // One statement per transaction, as separate webhook deliveries do it.
      const apart = sqliteStore();
      for (const statement of statements) await apart.batch([statement]);
      assert.deepEqual(await allRows(apart), [expected], order.join(', '));
      // And all in one transaction.
      const together = sqliteStore();
      await together.batch(statements);
      assert.deepEqual(await allRows(together), [expected], order.join(', '));
      checked++;
    }
  }
  assert.equal(checked, 2 + 6 + 14 + 30 + 62, 'every mixed sequence of 2 to 6 events was run');
});

serverTest('repeats of one kind alone: a grant stays granted, a refund alone makes an ownerless revoked row', async () => {
  for (let length = 1; length <= 4; length++) {
    const granted = sqliteStore();
    for (let i = 0; i < length; i++) await granted.batch([grant()]);
    assert.deepEqual(await allRows(granted), [{ source: 'stripe', external_id: 'pi_1', account_id: ACCOUNT, granted_at: 100, revoked_at: null, revoke_reason: null }]);
    const revoked = sqliteStore();
    for (let i = 0; i < length; i++) await revoked.batch([revoke()]);
    assert.deepEqual(await allRows(revoked), [{ source: 'stripe', external_id: 'pi_1', account_id: null, granted_at: null, revoked_at: 200, revoke_reason: 'refund' }]);
  }
});

serverTest('with two different grants and two different revokes, the first of each kind wins in every order', async () => {
  const events = [
    { name: 'grantA', statement: grant(ACCOUNT, 100) },
    { name: 'grantB', statement: grant(OTHER, 150) },
    { name: 'refund', statement: revoke('refund', 200) },
    { name: 'dispute', statement: revoke('dispute', 250) },
  ];
  const orders = permutations(events);
  assert.equal(orders.length, 24);
  for (const order of orders) {
    const store = sqliteStore();
    for (const event of order) await store.batch([event.statement]);
    const names = order.map((e) => e.name);
    const firstGrant = names.indexOf('grantA') < names.indexOf('grantB') ? { account_id: ACCOUNT, granted_at: 100 } : { account_id: OTHER, granted_at: 150 };
    const firstRevoke = names.indexOf('refund') < names.indexOf('dispute') ? { revoked_at: 200, revoke_reason: 'refund' } : { revoked_at: 250, revoke_reason: 'dispute' };
    assert.deepEqual(await allRows(store), [{ source: 'stripe', external_id: 'pi_1', ...firstGrant, ...firstRevoke }], names.join(', '));
    const row = toEntitlement(await store.first(SELECT_BY_PURCHASE, 'stripe', 'pi_1'));
    assert.equal(hasPass([row]), false, 'a revoked purchase never reads as a pass');
  }
});

serverTest('purchases do not touch each other: same id on the other store, and other ids', async () => {
  const store = sqliteStore();
  await store.batch([
    { sql: GRANT, params: ['stripe', 'same-id', ACCOUNT, 1] },
    { sql: GRANT, params: ['apple', 'same-id', ACCOUNT, 2] },
    { sql: GRANT, params: ['apple', 'other-id', OTHER, 3] },
    { sql: REVOKE, params: ['apple', 'same-id', 'refund', 9] },
  ]);
  const rows = await store.all('SELECT source, external_id, revoked_at FROM entitlements ORDER BY source, external_id');
  assert.deepEqual(rows, [
    { source: 'apple', external_id: 'other-id', revoked_at: null },
    { source: 'apple', external_id: 'same-id', revoked_at: 9 },
    { source: 'stripe', external_id: 'same-id', revoked_at: null },
  ]);
});

serverTest('detach frees Apple rows only, keeps their times, and can be repeated', async () => {
  const store = sqliteStore();
  await store.batch([
    { sql: GRANT, params: ['apple', 'tx_1', ACCOUNT, 1] },
    { sql: GRANT, params: ['stripe', 'pi_1', ACCOUNT, 2] },
    { sql: GRANT, params: ['apple', 'tx_2', OTHER, 3] },
  ]);
  await store.batch([{ sql: DETACH, params: [ACCOUNT] }]);
  await store.batch([{ sql: DETACH, params: [ACCOUNT] }]);
  assert.deepEqual(await store.all('SELECT source, external_id, account_id, granted_at FROM entitlements ORDER BY external_id'), [
    { source: 'stripe', external_id: 'pi_1', account_id: ACCOUNT, granted_at: 2 },
    { source: 'apple', external_id: 'tx_1', account_id: null, granted_at: 1 },
    { source: 'apple', external_id: 'tx_2', account_id: OTHER, granted_at: 3 },
  ]);
});

serverTest('hasPass matches the shared fixture the app also runs, and deviceHolds reads both refund signals', () => {
  const fixture = JSON.parse(readFileSync(new URL('../shared/fixtures/entitlement.json', import.meta.url), 'utf8'));
  assert.ok(fixture.cases.length >= 10);
  for (const c of fixture.cases) assert.equal(hasPass(c.rows), c.hasPass, c.name);
  assert.equal(deviceHolds({}, null), true);
  assert.equal(deviceHolds({}, { revokedAt: null }), true);
  assert.equal(deviceHolds({ revocationDate: 5 }, null), false);
  assert.equal(deviceHolds({}, { revokedAt: 5 }), false);
});

// ---- the rule across both stores, through the handlers

const reads = async (h, user, jws) => {
  const headers = jws ? { 'X-EI-Apple-Transaction': jws } : {};
  const web = (await h.call('GET', '/api/entitlement', { cookie: user.cookie })).body;
  const app = (await h.call('GET', '/api/entitlement', { bearer: user.appToken, headers })).body;
  const questions = (await h.call('GET', '/api/questions', { bearer: user.appToken, headers })).body.access;
  return { web: web.hasPass, app: app.hasPass, refunded: web.refunded, questions };
};
/** One person signed in on the website and in the app. */
async function person(h, email) {
  const web = await h.signIn(email, 'web');
  const app = await h.signIn(email, 'ios');
  return { ...web, appToken: app.token };
}
const link = (h, user, jws) => h.call('POST', '/api/apple/link', { bearer: user.appToken, body: { signedTransaction: jws } });
const refundStripe = (h, paymentIntent) => h.stripeEvent('charge.refunded', { id: 'ch_1', payment_intent: paymentIntent, refunded: true });

serverTest('no purchase: no pass anywhere', async () => {
  const h = await createHarness();
  const user = await person(h, 'none@example.test');
  assert.deepEqual(await reads(h, user), { web: false, app: false, refunded: false, questions: 'sample' });
});

serverTest('Apple only: on, and off on web and app once it is refunded', async () => {
  const h = await createHarness();
  const user = await person(h, 'apple@example.test');
  const jws = await h.appleTransaction('tx_1');
  assert.deepEqual((await link(h, user, jws)).body, { active: true });
  assert.deepEqual(await reads(h, user, jws), { web: true, app: true, refunded: false, questions: 'full' });
  assert.equal((await h.appleNotification('REFUND', 'tx_1')).status, 200);
  assert.deepEqual(await reads(h, user, jws), { web: false, app: false, refunded: true, questions: 'sample' });
});

serverTest('Stripe only: on, and off on web and app once it is refunded', async () => {
  const h = await createHarness();
  const user = await person(h, 'stripe@example.test');
  await h.stripeEvent('checkout.session.completed', h.paidSession(user.id, 'pi_1'));
  assert.deepEqual(await reads(h, user), { web: true, app: true, refunded: false, questions: 'full' });
  await refundStripe(h, 'pi_1');
  assert.deepEqual(await reads(h, user), { web: false, app: false, refunded: true, questions: 'sample' });
});

serverTest('both: refunding one of two leaves the pass on, refunding the second turns it off', async () => {
  for (const first of ['apple', 'stripe']) {
    const h = await createHarness();
    const user = await person(h, 'both@example.test');
    const jws = await h.appleTransaction('tx_1');
    await link(h, user, jws);
    await h.stripeEvent('checkout.session.completed', h.paidSession(user.id, 'pi_1'));
    assert.deepEqual(await reads(h, user, jws), { web: true, app: true, refunded: false, questions: 'full' });

    if (first === 'apple') await h.appleNotification('REFUND', 'tx_1'); else await refundStripe(h, 'pi_1');
    assert.deepEqual(await reads(h, user, jws), { web: true, app: true, refunded: false, questions: 'full' }, `${first} refunded first: the other purchase holds`);
    assert.equal(await h.count('entitlements'), 2);
    assert.equal((await h.store.first('SELECT COUNT(*) AS n FROM entitlements WHERE revoked_at IS NOT NULL')).n, 1);

    if (first === 'apple') await refundStripe(h, 'pi_1'); else await h.appleNotification('REFUND', 'tx_1');
    assert.deepEqual(await reads(h, user, jws), { web: false, app: false, refunded: true, questions: 'sample' }, 'both refunded');
  }
});

serverTest('the pass belongs to the account: another account sees nothing, and a new set needs no new purchase', async () => {
  const h = await createHarness();
  const buyer = await person(h, 'buyer@example.test');
  const stranger = await person(h, 'stranger@example.test');
  await h.stripeEvent('checkout.session.completed', h.paidSession(buyer.id, 'pi_1'));
  assert.deepEqual(await reads(h, stranger), { web: false, app: false, refunded: false, questions: 'sample' });
  h.store.db.prepare('INSERT INTO question_sets (id, position, full_json) VALUES (?, ?, ?)').run('later', 9, JSON.stringify({ id: 'later', questions: [] }));
  const sets = (await h.call('GET', '/api/questions', { cookie: buyer.cookie })).body.sets;
  assert.ok(sets.some((s) => s.id === 'later'), 'a set published after the purchase is included');
});
