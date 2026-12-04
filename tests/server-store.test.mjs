// The Store port: the migration, the in-memory adapter, and the D1 adapter over a D1-shaped wrapper.
import assert from 'node:assert/strict';
import { GRANT, REVOKE, SELECT_BY_PURCHASE } from '../server/domain/entitlement.js';
import { d1Store } from '../server/ports/d1Store.js';
import { fakeD1 } from './helpers/fakeD1.mjs';
import { createHarness, serverTest, sqliteStore } from './helpers/harness.mjs';

const TABLES = ['accounts', 'checkout_sessions', 'consent_records', 'entitlements', 'follows', 'login_codes', 'provider_events', 'question_sets', 'rate_limits', 'refund_flags', 'roundup_runs', 'roundup_sends', 'sessions', 'subscribers'];

const ADAPTERS = {
  'node:sqlite store': () => sqliteStore(),
  'D1 adapter over a D1-shaped wrapper': () => d1Store(fakeD1(sqliteStore().db)),
};

serverTest('the migration applies to an empty database and makes every table', async () => {
  const store = sqliteStore();
  const found = await store.all("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");
  assert.deepEqual(found.map((r) => r.name), TABLES);
  for (const table of TABLES) assert.equal((await store.first(`SELECT COUNT(*) AS n FROM ${table}`)).n, 0);
});

for (const [name, open] of Object.entries(ADAPTERS)) {
  serverTest(`${name}: first, all and batch return rows`, async () => {
    const store = open();
    assert.equal(await store.first('SELECT id FROM accounts WHERE id = ?1', 'nobody'), null);
    assert.deepEqual(await store.all('SELECT id FROM accounts'), []);
    const results = await store.batch([
      { sql: 'INSERT INTO accounts (id, email, created_at) VALUES (?1, ?2, ?3)', params: ['a1', 'a1@example.test', 5] },
      { sql: 'INSERT INTO accounts (id, email, created_at) VALUES (?1, ?2, ?3) RETURNING id, created_at', params: ['a2', 'a2@example.test', 6] },
      { sql: 'SELECT id FROM accounts ORDER BY id' },
    ]);
    assert.deepEqual(results, [[], [{ id: 'a2', created_at: 6 }], [{ id: 'a1' }, { id: 'a2' }]]);
    assert.deepEqual(await store.first('SELECT id, email FROM accounts WHERE id = ?1', 'a1'), { id: 'a1', email: 'a1@example.test' });
    assert.deepEqual(await store.all('SELECT id FROM accounts WHERE created_at > ?1 ORDER BY id', 0), [{ id: 'a1' }, { id: 'a2' }]);
    // A numbered parameter can be used twice in one statement.
    assert.deepEqual(await store.first('SELECT ?1 AS a, ?1 AS b, ?2 AS c', 'x', null), { a: 'x', b: 'x', c: null });
  });

  serverTest(`${name}: a batch is all or nothing`, async () => {
    const store = open();
    await assert.rejects(store.batch([
      { sql: 'INSERT INTO accounts (id, email, created_at) VALUES (?1, ?2, ?3)', params: ['a1', 'a1@example.test', 5] },
      { sql: 'INSERT INTO entitlements (source, external_id) VALUES (?1, ?2)', params: ['paypal', 'x'] }, // breaks a CHECK
    ]));
    assert.deepEqual(await store.all('SELECT id FROM accounts'), [], 'the first statement was rolled back');
    // The store still works after a failed batch.
    await store.batch([{ sql: 'INSERT INTO accounts (id, email, created_at) VALUES (?1, ?2, ?3)', params: ['a1', 'a1@example.test', 5] }]);
    assert.equal((await store.all('SELECT id FROM accounts')).length, 1);
  });

  serverTest(`${name}: the grant and revoke statements run and fill one row`, async () => {
    const store = open();
    await store.batch([
      { sql: REVOKE, params: ['stripe', 'pi_1', 'refund', 20] },
      { sql: GRANT, params: ['stripe', 'pi_1', 'acct', 10] },
      { sql: GRANT, params: ['stripe', 'pi_1', 'someone-else', 30] },
    ]);
    assert.deepEqual(await store.first(SELECT_BY_PURCHASE, 'stripe', 'pi_1'), {
      source: 'stripe', external_id: 'pi_1', account_id: 'acct', granted_at: 10, revoked_at: 20, revoke_reason: 'refund',
    });
  });
}

serverTest('the table refuses an owner without a paid time, and an unknown source or reason', async () => {
  const store = sqliteStore();
  const insert = (columns, ...values) => store.batch([{ sql: `INSERT INTO entitlements (${columns}) VALUES (${values.map((_, i) => `?${i + 1}`).join(', ')})`, params: values }]);
  await assert.rejects(insert('source, external_id, account_id', 'apple', 'x', 'acct'));
  await assert.rejects(insert('source, external_id', 'paypal', 'x'));
  await assert.rejects(insert('source, external_id, revoke_reason, revoked_at', 'apple', 'x', 'because', 1));
  await insert('source, external_id, revoke_reason, revoked_at', 'apple', 'x', 'refund', 1);
});

serverTest('a whole purchase runs through the D1 adapter: sign in, pay, read questions, refund', async () => {
  const h = await createHarness({ wrapDb: (db) => d1Store(fakeD1(db)) });
  const user = await h.signIn('d1@example.test');
  assert.equal((await h.stripeEvent('checkout.session.completed', h.paidSession(user.id, 'pi_d1'))).status, 200);
  assert.equal((await h.call('GET', '/api/entitlement', { cookie: user.cookie })).body.hasPass, true);
  assert.equal((await h.call('GET', '/api/questions', { cookie: user.cookie })).body.access, 'full');
  assert.equal((await h.stripeEvent('charge.refunded', { id: 'ch_1', payment_intent: 'pi_d1', refunded: true })).status, 200);
  assert.deepEqual((await h.call('GET', '/api/entitlement', { cookie: user.cookie })).body, { signedIn: true, email: 'd1@example.test', hasPass: false, refunded: true });
  assert.equal((await h.call('POST', '/api/account/delete', { cookie: user.cookie, body: {} })).status, 200);
  assert.equal(await h.count('accounts'), 0);
});
