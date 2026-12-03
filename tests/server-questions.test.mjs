// GET /api/questions: the only place locked question text leaves the server, and only for a pass holder.
// The sets are a small fixture of our own (tests/helpers/harness.mjs), not the files under content/questions/.
import assert from 'node:assert/strict';
import { freeCount } from '../assets/rules.js';
import { createHarness, QUESTION_SETS, serverTest } from './helpers/harness.mjs';

const lockedPrompts = QUESTION_SETS.flatMap((set) => set.questions.filter((q) => !q.free).map((q) => q.prompt));
const withTx = (jws) => ({ headers: { 'X-EI-Apple-Transaction': jws } });

async function holder(h, email = 'holder@example.test') {
  const user = await h.signIn(email);
  await h.stripeEvent('checkout.session.completed', h.paidSession(user.id, `pi_${user.id.slice(0, 6)}`));
  return user;
}

serverTest('the fixture is a fair test: every set has locked questions and follows the free-sample rule', () => {
  assert.deepEqual(QUESTION_SETS.map((s) => s.questions.length), [7, 3]);
  for (const set of QUESTION_SETS) assert.equal(set.questions.filter((q) => q.free).length, freeCount(set.questions.length));
  assert.equal(lockedPrompts.length, 4 + 2);
  assert.ok(lockedPrompts.every((p) => p.includes('LOCKED')));
});

serverTest('without a pass the reply is the sample: free questions, locked counts, and no locked text at all', async () => {
  const h = await createHarness();
  const signedIn = await h.signIn('nopass@example.test');
  for (const options of [{}, { cookie: signedIn.cookie }, { cookie: 'made-up' }, withTx('not.a.jws')]) {
    const reply = await h.call('GET', '/api/questions', options);
    assert.equal(reply.status, 200);
    assert.equal(reply.body.access, 'sample');
    assert.ok(!reply.text.includes('LOCKED'), 'no locked prompt');
    for (const prompt of lockedPrompts) assert.ok(!reply.text.includes(prompt));
    assert.ok(!reply.text.includes('note for alpha-q1'), 'no source note of a locked question');
    assert.ok(!reply.text.includes('alpha-q1"'), 'no id of a locked question');
    assert.deepEqual(reply.body.sets.map((s) => s.id), ['alpha', 'beta']);
    const [alpha, beta] = reply.body.sets;
    assert.equal(alpha.total, 7);
    assert.deepEqual(alpha.free.map((q) => q.id), ['alpha-q2', 'alpha-q4', 'alpha-q6'], 'the free ones, in set order');
    assert.equal(alpha.locked.reduce((sum, row) => sum + row.count, 0), 4);
    assert.equal(alpha.questions, undefined);
    assert.equal(beta.free.length + beta.locked.reduce((sum, row) => sum + row.count, 0), 3);
  }
});

serverTest('with a pass the reply holds all n questions of every set', async () => {
  const h = await createHarness();
  const user = await holder(h);
  const reply = await h.call('GET', '/api/questions', { cookie: user.cookie });
  assert.equal(reply.status, 200);
  assert.equal(reply.body.access, 'full');
  assert.deepEqual(reply.body.sets, QUESTION_SETS);
  assert.deepEqual(reply.body.sets.map((s) => s.questions.length), [7, 3]);
  for (const prompt of lockedPrompts) assert.ok(reply.text.includes(prompt));
  assert.equal(reply.headers.get('cache-control'), 'no-store');
});

serverTest('?set= picks one set, for the sample and for the full view, and an unknown id gives none', async () => {
  const h = await createHarness();
  const user = await holder(h);
  const sample = (await h.call('GET', '/api/questions?set=beta')).body;
  assert.equal(sample.access, 'sample');
  assert.deepEqual(sample.sets.map((s) => s.id), ['beta']);
  const full = (await h.call('GET', '/api/questions?set=beta', { cookie: user.cookie })).body;
  assert.deepEqual(full.sets, [QUESTION_SETS[1]]);
  assert.deepEqual((await h.call('GET', '/api/questions?set=nope', { cookie: user.cookie })).body, { access: 'full', sets: [] });
  assert.deepEqual((await h.call('GET', "/api/questions?set=' OR 1=1 --")).body, { access: 'sample', sets: [] });
});

serverTest('a refund puts the reader back on the sample', async () => {
  const h = await createHarness();
  const user = await holder(h);
  assert.equal((await h.call('GET', '/api/questions', { cookie: user.cookie })).body.access, 'full');
  await h.stripeEvent('charge.refunded', { id: 'ch_1', payment_intent: `pi_${user.id.slice(0, 6)}`, refunded: true });
  const after = await h.call('GET', '/api/questions', { cookie: user.cookie });
  assert.equal(after.body.access, 'sample');
  assert.ok(!after.text.includes('LOCKED'));
});

serverTest('a set that breaks the free-sample rule, or is too small, is left out of the sample and never sent whole', async () => {
  const tooManyFree = structuredClone(QUESTION_SETS[0]);
  tooManyFree.id = 'broken';
  tooManyFree.questions.forEach((q) => { q.free = true; });
  const tooSmall = { ...structuredClone(QUESTION_SETS[1]), id: 'tiny' };
  tooSmall.questions = tooSmall.questions.slice(1);
  const h = await createHarness({ questionSets: [tooManyFree, ...QUESTION_SETS, tooSmall] });
  const reply = await h.call('GET', '/api/questions');
  assert.equal(reply.body.access, 'sample');
  assert.deepEqual(reply.body.sets.map((s) => s.id), ['alpha', 'beta']);
  assert.ok(!reply.text.includes('LOCKED'));
  assert.deepEqual((await h.call('GET', '/api/questions?set=broken')).body, { access: 'sample', sets: [] });
});

serverTest('a store error is a 503, never the full sets by mistake', async () => {
  const h = await createHarness();
  const user = await holder(h);
  const original = h.ports.store.all;
  // The entitlement lookup fails: the server cannot tell whether this reader holds a pass.
  h.ports.store.all = async () => { throw new Error('database is down'); };
  for (const options of [{ cookie: user.cookie }, {}]) {
    const reply = await h.call('GET', '/api/questions', options);
    assert.equal(reply.status, 503);
    assert.equal(reply.text, '{"error":"unavailable"}');
  }
  // A set row that cannot be read fails the same way.
  h.ports.store.all = original;
  h.store.db.prepare("UPDATE question_sets SET full_json = '{broken' WHERE id = 'beta'").run();
  assert.equal((await h.call('GET', '/api/questions')).status, 503);
  assert.equal((await h.call('GET', '/api/questions?set=alpha')).status, 200);
});

serverTest('a signed Apple transaction opens the full sets, and reads with it are limited per purchase', async () => {
  const h = await createHarness();
  const jws = await h.appleTransaction('tx_1');
  for (let i = 0; i < 60; i++) {
    const reply = await h.call('GET', '/api/questions?set=beta', withTx(jws));
    assert.equal(reply.status, 200);
    assert.equal(reply.body.access, 'full');
  }
  const over = await h.call('GET', '/api/questions?set=beta', withTx(jws));
  assert.equal(over.status, 429);
  assert.ok(!over.text.includes('LOCKED'));
  // Another purchase has its own count, and a signed-in holder is not counted at all.
  assert.equal((await h.call('GET', '/api/questions', withTx(await h.appleTransaction('tx_2')))).body.access, 'full');
  const user = await holder(h);
  for (let i = 0; i < 3; i++) assert.equal((await h.call('GET', '/api/questions', { cookie: user.cookie, ...withTx(jws) })).status, 200);
  h.clock.advance(3600);
  assert.equal((await h.call('GET', '/api/questions', withTx(jws))).status, 200, 'the next hour opens again');
});

// GET /api/guide: the interview guide goes to a pass holder only.
serverTest('the guide: none without a pass, the whole guide with one', async () => {
  const h = await createHarness();
  const firstHeading = (await import('../shared/generated/guide.js')).default.sections[0].heading;
  const signedIn = await h.signIn('noguide@example.test');
  for (const options of [{}, { cookie: signedIn.cookie }, withTx('not.a.jws')]) {
    const reply = await h.call('GET', '/api/guide', options);
    assert.equal(reply.status, 200);
    assert.deepEqual(reply.body, { access: 'none' });
    assert.ok(!reply.text.includes(firstHeading));
  }
  const user = await holder(h, 'guide@example.test');
  const full = await h.call('GET', '/api/guide', { cookie: user.cookie });
  assert.equal(full.body.access, 'full');
  assert.equal(full.body.guide.sections[0].heading, firstHeading);
  assert.equal(full.headers.get('cache-control'), 'no-store');
});
