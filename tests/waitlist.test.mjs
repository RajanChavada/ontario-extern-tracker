import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/waitlist.js';

// Stand-in for the D1 binding: records the values of each batch's INSERT.
const fakeDb = () => {
  const rows = [];
  return { rows, prepare: sql => ({ sql, bind: (...v) => ({ sql, v }) }), batch: async st => { rows.push(st.find(s => s.v).v); } };
};
const post = (body, db = fakeDb()) => onRequestPost({ request: new Request('https://x/api/waitlist', { method: 'POST', body: JSON.stringify(body) }), env: { WAITLIST_DB: db } });

test('waitlist: stores email, price, utm_source and a timestamp; rejects bad input without storing', async () => {
  const db = fakeDb();
  assert.equal((await post({ email: ' Sam@School.CA ', price: '20', utm_source: 'tiktok' }, db)).status, 200);
  assert.equal((await post({ email: 'a@b.ca', price: '0' }, db)).status, 200);
  const [[email, price, src, at], [, zero, none]] = db.rows;
  assert.deepEqual([email, price, src, zero, none], ['sam@school.ca', 20, 'tiktok', 0, null]);
  assert.match(at, /^\d{4}-\d\d-\d\dT/);
  for (const bad of [{ email: 'a@b.ca', price: '' }, { email: 'a@b.ca', price: '15' }, { email: 'a@b.ca' }, { email: 'nope', price: '10' }, {}])
    assert.equal((await post(bad, db)).status, 400, JSON.stringify(bad));
  assert.equal(db.rows.length, 2);
  assert.equal((await onRequestPost({ request: new Request('https://x', { method: 'POST', body: 'not json' }), env: {} })).status, 400);
  assert.equal((await post({ email: 'a@b.ca', price: '10' }, null)).status, 503); // binding not set up yet: fail, never fake success
});
