import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_LIMITS, CATEGORY_ORDER, freeCount, isShowable, lockedSummary, publicView, hasPass } from '../assets/rules.js';

const root = new URL('../', import.meta.url).pathname;
const json = (p) => JSON.parse(readFileSync(root + p, 'utf8'));
const contract = json('shared/contract.json');

// A synthetic set: `cats` is one category per question, `freeAt` the positions marked free.
const makeSet = (cats, freeAt, extra = {}) => ({
  id: 'set-x', scope: 'hospital', hospitalId: 'h', title: 'T', generatedOn: '2026-12-01', status: 'draft',
  sources: [{ id: 's1', url: 'https://example.org/a', title: 'A page', fetched_on: '2026-12-01', label: 'a page' }],
  questions: cats.map((category, i) => ({ id: `q${i + 1}`, category, format: 'star', prompt: `PROMPT-${i + 1}-${freeAt.includes(i) ? 'free' : 'LOCKED'}`, from: { source: 's1', note: `NOTE-${i + 1}-${freeAt.includes(i) ? 'free' : 'LOCKED'}` }, free: freeAt.includes(i) })),
  ...extra,
});
const B = 'behavioural', C = 'clinical_scenario', P = 'prioritization';

// ---------- The free-sample rule ----------
test('the limits in assets/rules.js equal shared/contract.json', () => {
  assert.deepEqual({ ...DEFAULT_LIMITS }, { freeMax: contract.questions.freeMax, minSetSize: contract.questions.minSetSize });
  assert.deepEqual([...CATEGORY_ORDER], Object.keys(contract.questions.categories));
});

test('freeCount for every n from 0 to 200: fewer than half, at most 5, none below 3', () => {
  for (let n = 0; n <= 200; n++) {
    const free = freeCount(n);
    assert.ok(Number.isInteger(free) && free >= 0, `n=${n}`);
    assert.ok(free <= 5, `n=${n}: at most 5`);
    if (n < 3) { assert.equal(free, 0, `n=${n}`); assert.equal(isShowable(n), false, `n=${n}`); continue; }
    assert.equal(isShowable(n), true, `n=${n}`);
    assert.ok(free >= 1, `n=${n}: a shown set has a free sample`);
    assert.ok(free * 2 < n, `n=${n}: fewer than half`);
    assert.equal(free, Math.min(5, Math.floor((n - 1) / 2)), `n=${n}`);
  }
  assert.deepEqual([3, 6, 9, 12].map((n) => freeCount(n)), [1, 2, 4, 5]);
  assert.deepEqual([0, 1, 2, 4, 5, 11, 13, 200].map((n) => freeCount(n)), [0, 0, 0, 1, 2, 5, 5, 5]);
});

test('freeCount takes its limits as arguments', () => {
  assert.equal(freeCount(12, { freeMax: 2, minSetSize: 3 }), 2);
  assert.equal(freeCount(4, { freeMax: 5, minSetSize: 5 }), 0);
  assert.equal(isShowable(4, { minSetSize: 5 }), false);
  for (let n = 0; n <= 200; n++) assert.equal(freeCount(n, contract.questions), freeCount(n), `n=${n}`);
});

test('shared/fixtures/free-sample.json holds the rule for n = 0..200', () => {
  const { cases } = json('shared/fixtures/free-sample.json');
  assert.equal(cases.length, 201);
  cases.forEach((c, i) => assert.deepEqual(c, { n: i, free: freeCount(i), showable: isShowable(i) }));
});

// ---------- Public view ----------
test('publicView: free questions in set order, locked ones as counts, free plus locked equals n', () => {
  for (let n = 3; n <= 40; n++) {
    const cats = Array.from({ length: n }, (_, i) => [B, C, P][i % 3]);
    // spread the free ones through the set, so position cannot be what decides it
    const freeAt = Array.from({ length: freeCount(n) }, (_, k) => n - 1 - 2 * k).reverse();
    const view = publicView(makeSet(cats, freeAt));
    assert.equal(view.total, n);
    assert.deepEqual(view.free.map((q) => q.id), freeAt.map((i) => `q${i + 1}`), `n=${n}: set order`);
    assert.equal(view.free.length + view.locked.reduce((s, r) => s + r.count, 0), n, `n=${n}`);
    assert.deepEqual(view.locked.map((r) => r.category), CATEGORY_ORDER.filter((c) => view.locked.some((r) => r.category === c)), `n=${n}: category order`);
  }
});

test('publicView never returns a locked prompt, id or source note, and drops status and unknown fields', () => {
  const set = makeSet([B, B, B, B, B, B, B, C, C, C, P, P], [0, 1, 2, 7, 10], { scope: 'posting', postingId: 'p1', sample: true, internal_note: 'SECRET-NOTE' });
  set.questions[4].answer_key = 'SECRET-KEY';
  set.questions[0].answer_key = 'SECRET-KEY';
  const view = publicView(set);
  const text = JSON.stringify(view);
  assert.doesNotMatch(text, /LOCKED|SECRET/);
  for (const q of set.questions.filter((q) => !q.free)) assert.ok(!text.includes(`"${q.id}"`), `${q.id} is locked`);
  assert.deepEqual(Object.keys(view), ['id', 'scope', 'hospitalId', 'postingId', 'title', 'generatedOn', 'sample', 'sources', 'total', 'free', 'locked']);
  assert.equal(view.status, undefined);
  assert.deepEqual(view.locked, [{ category: B, count: 4 }, { category: C, count: 2 }, { category: P, count: 1 }]);
  assert.deepEqual(view.free[3], { id: 'q8', category: C, format: 'star', prompt: 'PROMPT-8-free', from: { source: 's1', note: 'NOTE-8-free' }, free: true });
  assert.deepEqual(view.sources, set.sources);
  // a hospital set carries no postingId key and a real set no sample key
  assert.deepEqual(Object.keys(publicView(makeSet([B, B, B], [0]))), ['id', 'scope', 'hospitalId', 'title', 'generatedOn', 'sources', 'total', 'free', 'locked']);
});

test('lockedSummary: fixed category order, categories with nothing locked left out', () => {
  const qs = makeSet([P, C, B, P, B, B, B, C, B], [1, 7, 2, 4]).questions;
  assert.deepEqual(lockedSummary(qs), [{ category: B, count: 3 }, { category: P, count: 2 }]);
  assert.deepEqual(lockedSummary([]), []);
});

test('publicView throws when a set breaks the rule', () => {
  assert.throws(() => publicView(makeSet([B, B], [])), /too small to show/);
  assert.throws(() => publicView(makeSet([], [])), /too small to show/);
  assert.throws(() => publicView(makeSet([B, B, B, B, B, B], [0])), /1 question\(s\) marked free, a set of 6 must have exactly 2/);
  assert.throws(() => publicView(makeSet([B, B, B, B, B, B], [0, 1, 2])), /must have exactly 2/);
  assert.throws(() => publicView(makeSet([B, B, B], [])), /must have exactly 1/);
  assert.throws(() => publicView(makeSet([B, 'trivia', B], [0])), /category outside/);
});

// ---------- The pass ----------
test('hasPass matches every case in shared/fixtures/entitlement.json', () => {
  const { cases } = json('shared/fixtures/entitlement.json');
  assert.ok(cases.length >= 8);
  assert.equal(new Set(cases.map((c) => c.name)).size, cases.length, 'case names are unique');
  for (const c of cases) assert.equal(hasPass(c.rows), c.hasPass, c.name);
  assert.ok(cases.some((c) => c.hasPass) && cases.some((c) => !c.hasPass));
});
