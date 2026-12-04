import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_LIMITS, CATEGORY_ORDER, freeCount, isShowable, lockedSummary, publicView, hasPass } from '../assets/rules.js';
import { FORMATS, validateQuestionSet, loadQuestionSets, setsForBuild, questionsIndex, lockedPromptsIn } from '../scripts/questions.mjs';
import { generatedFiles } from '../scripts/gen-shared.mjs';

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

// ---------- Question set files ----------
const lockedTotal = (view) => view.locked.reduce((sum, row) => sum + row.count, 0);
const counts = (view) => [view.total, view.free.length, ...CATEGORY_ORDER.map((c) => view.locked.find((r) => r.category === c)?.count ?? 0)];
/** A throwaway repo root holding the given files under content/questions/. */
function tempRoot(files) {
  const dir = mkdtempSync(join(tmpdir(), 'ei-sets-'));
  for (const [name, value] of Object.entries(files)) {
    mkdirSync(join(dir, 'content/questions', name, '..'), { recursive: true });
    writeFileSync(join(dir, 'content/questions', name), typeof value === 'string' ? value : JSON.stringify(value));
  }
  return dir;
}

test('validateQuestionSet: a well-formed set has no problems, whatever its size', () => {
  for (let n = 0; n <= 14; n++) {
    const cats = Array.from({ length: n }, (_, i) => [B, C, P][i % 3]);
    assert.deepEqual(validateQuestionSet(makeSet(cats, Array.from({ length: freeCount(n) }, (_, k) => k * 2))), [], `n=${n}`);
  }
  assert.deepEqual(validateQuestionSet(makeSet([B, B, B], [2], { scope: 'posting', postingId: 'p-1', status: 'published' })), []);
  assert.deepEqual([...FORMATS], Object.keys(contract.questions.formats));
});

test('validateQuestionSet: a set with the wrong number of free flags fails', () => {
  assert.match(validateQuestionSet(makeSet([B, B, B, B, B, B], [0])).join('\n'), /1 question\(s\) marked free, a set of 6 must have exactly 2/);
  assert.match(validateQuestionSet(makeSet([B, B, B, B, B, B], [0, 1, 2])).join('\n'), /3 question\(s\) marked free, a set of 6 must have exactly 2/);
  assert.match(validateQuestionSet(makeSet([B, B, B], [])).join('\n'), /must have exactly 1/);
  assert.match(validateQuestionSet(makeSet([B, B], [0])).join('\n'), /a set of 2 must have exactly 0/);
  const twelve = Array.from({ length: 12 }, () => B);
  assert.match(validateQuestionSet(makeSet(twelve, [0, 1, 2, 3, 4, 5])).join('\n'), /a set of 12 must have exactly 5/);
  assert.deepEqual(validateQuestionSet(makeSet(twelve, [0, 3, 5, 8, 11])), []);
});

test('validateQuestionSet: names each missing or wrong field', () => {
  const good = () => makeSet([B, C, P], [1]);
  const problems = (change) => { const set = good(); change(set); return validateQuestionSet(set).join('\n'); };
  assert.deepEqual(validateQuestionSet(null), ['a set must be a JSON object']);
  assert.deepEqual(validateQuestionSet([]), ['a set must be a JSON object']);
  assert.match(problems((s) => { s.id = 'Set X'; }), /id must be a slug/);
  assert.match(problems((s) => { s.scope = 'unit'; }), /scope must be "posting", "hospital" or "general"/);
  assert.match(problems((s) => { delete s.hospitalId; }), /hospitalId is needed/);
  assert.deepEqual(validateQuestionSet((() => { const s = good(); s.scope = 'general'; delete s.hospitalId; return s; })()), [], 'a general set has no hospital');
  assert.match(problems((s) => { s.scope = 'general'; }), /a general set must not carry hospitalId or postingId/);
  assert.match(problems((s) => { s.questions[0].tips = []; }), /question 1: tips, when given, must be a list of short texts/);
  assert.match(problems((s) => { s.questions[0].tips = ['ok', ' ']; }), /question 1: tips, when given/);
  assert.match(problems((s) => { s.scope = 'posting'; }), /a posting set needs postingId/);
  assert.match(problems((s) => { s.postingId = 'p-1'; }), /a hospital set must not carry postingId/);
  assert.match(problems((s) => { s.title = ' '; }), /title is needed/);
  assert.match(problems((s) => { delete s.generatedOn; }), /generatedOn must be a date/);
  assert.match(problems((s) => { s.generatedOn = '2026-02-30'; }), /generatedOn must be a date/);
  assert.match(problems((s) => { s.status = 'live'; }), /status must be "draft" or "published"/);
  assert.match(problems((s) => { s.sample = false; }), /sample may only be true/);
  assert.match(problems((s) => { s.sample = true; s.status = 'published'; }), /a sample set is never published/);
  assert.match(problems((s) => { delete s.sources; }), /sources must be a list[\s\S]*from\.source "s1" is not one of this set's sources/);
  assert.match(problems((s) => { s.sources[0].url = 'http://example.org/a'; }), /source 1: url must be an https link/);
  assert.match(problems((s) => { s.sources[0].fetched_on = 'yesterday'; }), /source 1: fetched_on must be a date/);
  assert.match(problems((s) => { delete s.sources[0].label; }), /source 1: label is needed/);
  assert.match(problems((s) => { delete s.sources[0].title; }), /source 1: title is needed/);
  assert.match(problems((s) => { s.sources.push({ ...s.sources[0] }); }), /source 2: id is needed and must be unique/);
  assert.match(problems((s) => { delete s.questions; }), /questions must be a list/);
  assert.match(problems((s) => { s.questions[1].id = 'q1'; }), /question 2: id is needed and must be unique/);
  assert.match(problems((s) => { s.questions[0].category = 'trivia'; }), /question 1: category must be one of behavioural, clinical_scenario, prioritization, motivation/);
  assert.match(problems((s) => { s.questions[0].format = 'essay'; }), /question 1: format must be one of star, scenario, prioritization, open/);
  assert.match(problems((s) => { s.questions[2].prompt = ''; }), /question 3: prompt is needed/);
  assert.match(problems((s) => { s.questions[2].free = 'no'; }), /question 3: free must be true or false/);
  assert.match(problems((s) => { delete s.questions[0].from; }), /question 1: from is needed/);
  assert.match(problems((s) => { s.questions[0].from.source = 'elsewhere'; }), /question 1: from\.source "elsewhere" is not one of this set's sources/);
  assert.match(problems((s) => { s.questions[0].from.note = ''; }), /question 1: from\.note is needed/);
  assert.match(problems((s) => { s.questions[0] = 'a string'; }), /question 1: must be an object/);
});

test('the two sample sets are valid and carry the counts and wording of the v3.1 screens', () => {
  assert.deepEqual(loadQuestionSets().filter((s) => s.sample), [], 'no sample set unless asked for');
  const sets = loadQuestionSets({ includeSamples: true }).filter((s) => s.sample);
  const byId = Object.fromEntries(sets.map((s) => [s.id, s]));
  assert.deepEqual(Object.keys(byId).sort(), ['sunnybrook-hospital', 'sunnybrook-medicine']);
  for (const set of sets) {
    assert.deepEqual(validateQuestionSet(set), [], set.id);
    assert.deepEqual([set.sample, set.status, set.generatedOn], [true, 'draft', '2026-12-01'], set.id);
    for (const s of set.sources) assert.match(`${s.title} ${s.url}`, /sample link.*sample-/, `${set.id}: source ${s.id} is marked as a sample link`);
    assert.doesNotMatch(JSON.stringify(set), /\b(official|verified|reviewed|approved|real questions|actual interview)\b/i, set.id);
    assert.equal(JSON.stringify(set).includes(String.fromCharCode(0x2014)), false, `${set.id}: no long dash`);
  }
  // total, free, then locked behavioural, scenarios, prioritization, motivation
  assert.deepEqual(counts(publicView(byId['sunnybrook-medicine'])), [12, 5, 4, 2, 1, 0]);
  assert.deepEqual(counts(publicView(byId['sunnybrook-hospital'])), [9, 4, 3, 1, 1, 0]);
  const medicine = byId['sunnybrook-medicine'];
  assert.deepEqual(CATEGORY_ORDER.map((c) => medicine.questions.filter((q) => q.category === c).length), [7, 3, 2, 0]);
  assert.deepEqual(publicView(medicine).free.map((q) => [q.prompt, q.from.note]), [
    ['Tell us about a time you noticed a change in a patient. What did you do first?', "a requirement in the hospital's posting"],
    ['Describe a time you got feedback you did not expect. What did you change?', 'a standard interview format (STAR)'],
    ['Tell us about a time you asked for help on a placement. What made you ask?', 'a public entry-to-practice standard'],
    ['A patient you are walking with says they feel dizzy. What do you do first?', 'the unit named in the posting'],
    ['Call bell, meal tray, restocking: all at once. What comes first, and why?', 'a standard prioritization exercise'],
  ]);
  // the screens number them 1, 2, 8 and 11 of 12, so the free sample is not the first five
  assert.deepEqual(medicine.questions.flatMap((q, i) => (q.free ? [i + 1] : [])), [1, 2, 3, 8, 11]);
  assert.deepEqual(publicView(byId['sunnybrook-hospital']).free.map((q) => [q.prompt, q.from.note]), [
    ['Sunnybrook lists its values online. Choose one and describe a time you acted on it.', "the hospital's published values page"],
    ['Describe a time you had to learn something quickly on placement. How did you do it?', "the hospital's careers page"],
    ['Tell us about a time you spoke up about a safety concern. What happened next?', 'a public entry-to-practice standard'],
    ["A family member asks you what a patient's test results mean. What do you do?", 'a public professional-practice standard'],
  ]);
  assert.deepEqual(medicine.sources.map((s) => s.label), ['the posting on sunnybrook.ca', "Sunnybrook's published values page", 'its careers page', 'a public entry-to-practice standard for nurses', 'standard interview formats such as STAR']);
  // both attach to the sample feed: the posting set to a posting of that hospital
  const feed = json('shared/fixtures/v31-feed.json');
  const posting = feed.postings.find((p) => p.id === medicine.postingId);
  assert.deepEqual([medicine.scope, posting?.hospital_id, posting?.title], ['posting', medicine.hospitalId, medicine.title]);
  assert.equal(medicine.sources[0].url, posting.source_url);
  assert.deepEqual([byId['sunnybrook-hospital'].scope, byId['sunnybrook-hospital'].postingId], ['hospital', undefined]);
  assert.ok(feed.hospitals.some((h) => h.id === byId['sunnybrook-hospital'].hospitalId));
});

test('loadQuestionSets: reads every folder, throws on a bad file and names it', () => {
  const published = makeSet([B, C, P], [0], { id: 'real-one', status: 'published' });
  const sample = makeSet([B, C, P], [0], { id: 'sample-one', sample: true });
  const root = tempRoot({ 'real-one.json': published, 'deep/er/draft-one.json': makeSet([B, B], [], { id: 'draft-one' }), 'sample/sample-one.json': sample, 'README.md': '# not a set' });
  assert.deepEqual(loadQuestionSets({ root }).map((s) => s.id), ['draft-one', 'real-one']);
  assert.deepEqual(loadQuestionSets({ root, includeSamples: true }).map((s) => s.id), ['draft-one', 'real-one', 'sample-one']);
  assert.deepEqual(loadQuestionSets({ root: root + '/' }).map((s) => s.id), ['draft-one', 'real-one']);
  rmSync(root, { recursive: true, force: true });

  const throwsFor = (files, pattern) => { const dir = tempRoot(files); assert.throws(() => loadQuestionSets({ root: dir, includeSamples: true }), pattern); assert.throws(() => loadQuestionSets({ root: dir }), pattern); rmSync(dir, { recursive: true, force: true }); };
  throwsFor({ 'bad.json': makeSet([B, B, B, B, B, B], [0], { status: 'published' }) }, /content\/questions\/bad\.json: not a valid question set:\n {2}1 question\(s\) marked free, a set of 6 must have exactly 2/);
  throwsFor({ 'sample/bad.json': makeSet([B, B, B], [], { sample: true }) }, /content\/questions\/sample\/bad\.json: not a valid question set/);
  throwsFor({ 'broken.json': '{ "id": ' }, /content\/questions\/broken\.json: not valid JSON/);
  throwsFor({ 'a.json': published, 'b.json': published }, /content\/questions\/b\.json: set id "real-one" is already used by content\/questions\/a\.json/);
  throwsFor({ 'loose-sample.json': sample }, /a sample set must live there/);
  throwsFor({ 'sample/unflagged.json': published }, /must say "sample": true/);
  const empty = mkdtempSync(join(tmpdir(), 'ei-sets-'));
  assert.deepEqual(loadQuestionSets({ root: empty }), []); // no content/questions folder at all
  rmSync(empty, { recursive: true, force: true });
});

test('setsForBuild: published sets everywhere, sample sets in a preview only, drafts nowhere', () => {
  const sets = [makeSet([B, B, B], [0], { id: 'pub', status: 'published' }), makeSet([B, B, B], [0], { id: 'draft' }), makeSet([B, B, B], [0], { id: 'sample', sample: true })];
  assert.deepEqual(setsForBuild(sets, 'main').map((s) => s.id), ['pub']);
  assert.deepEqual(setsForBuild(sets, 'preview').map((s) => s.id), ['pub', 'sample']);
  assert.deepEqual(setsForBuild(sets, 'anything else').map((s) => s.id), ['pub']);
  assert.deepEqual(setsForBuild(loadQuestionSets({ includeSamples: true }), 'main').filter((s) => s.sample), [], 'a main build never gets a sample set');
});

test('questionsIndex: public views only, sets with fewer than 3 questions absent, free plus locked equals n', () => {
  const small = [0, 1, 2].map((n) => makeSet(Array.from({ length: n }, () => B), [], { id: `small-${n}`, status: 'published' }));
  // the newest set (Nov 20) is not the last one in the list
  const days = { 3: '2026-11-05', 6: '2026-11-20', 9: '2026-11-01', 12: '2026-11-12', 40: '2026-11-09' };
  const shown = [3, 6, 9, 12, 40].map((n) => makeSet(Array.from({ length: n }, (_, i) => [B, C, P][i % 3]), Array.from({ length: freeCount(n) }, (_, k) => n - 1 - k), { id: `set-${n}`, status: 'published', generatedOn: days[n] }));
  const index = questionsIndex([...small, ...shown]);
  assert.deepEqual(Object.keys(index), ['schema', 'generated_on', 'sets']);
  assert.deepEqual([index.schema, index.generated_on], [1, '2026-11-20']);
  assert.deepEqual(index.sets.map((s) => s.id), shown.map((s) => s.id));
  for (const [i, view] of index.sets.entries()) {
    assert.equal(view.free.length + lockedTotal(view), shown[i].questions.length, view.id);
    assert.equal(view.total, shown[i].questions.length, view.id);
    assert.equal(view.free.length, freeCount(view.total), view.id);
    assert.equal(view.questions, undefined);
  }
  assert.doesNotMatch(JSON.stringify(index), /LOCKED|small-/);
  assert.deepEqual(questionsIndex(small), { schema: 1, generated_on: null, sets: [] });
  // the real files: what a preview shows
  const all = loadQuestionSets({ includeSamples: true });
  const preview = questionsIndex(setsForBuild(all, 'preview'));
  assert.equal(preview.sets.length, all.filter((s) => s.sample || s.status === 'published').length);
  for (const view of preview.sets) {
    const set = all.find((s) => s.id === view.id);
    assert.equal(view.free.length + lockedTotal(view), set.questions.length, view.id);
    assert.equal(view.sample, set.sample === true ? true : undefined, view.id);
  }
  assert.deepEqual(lockedPromptsIn(JSON.stringify(preview), all), []);
});

test('shared/generated/questions-index.json is current, and holds published sets only', () => {
  const committed = readFileSync(root + 'shared/generated/questions-index.json', 'utf8');
  assert.equal(committed, generatedFiles()['shared/generated/questions-index.json'], 'run: node scripts/gen-shared.mjs');
  const index = JSON.parse(committed);
  assert.deepEqual(Object.keys(index), ['schema', 'generated_on', 'sets']);
  assert.ok(index.sets.every((s) => s.sample === undefined), 'no sample set in the app bundle');
  assert.deepEqual(index, questionsIndex(setsForBuild(loadQuestionSets({ includeSamples: true }), 'main')));
});

test('lockedPromptsIn finds a locked prompt however a file wrote it, and never flags a free one', () => {
  const set = makeSet([B, B, B], [0]);
  set.questions[0].prompt = 'A free prompt about a patient\'s "plan". What next?';
  set.questions[1].prompt = 'A patient\'s tray & the "diet" sign <do not> match. What do you do?';
  const [free, locked] = set.questions.map((q) => q.prompt);
  const html = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const hit = [{ set: 'set-x', question: 'q2' }];
  assert.deepEqual(lockedPromptsIn(`<p>${locked}</p>`, [set]), hit);
  assert.deepEqual(lockedPromptsIn(`<p>${html(locked)}</p>`, [set]), hit);
  assert.deepEqual(lockedPromptsIn(JSON.stringify({ prompt: locked }), [set]), hit);
  assert.deepEqual(lockedPromptsIn(JSON.stringify({ html: `<p>${html(locked)}</p>` }, null, 2), [set]), hit);
  assert.deepEqual(lockedPromptsIn(`<p>${locked.toUpperCase().replace(/ /g, '\n   ')}</p>`, [set]), hit);
  assert.deepEqual(lockedPromptsIn(`<p>${free}</p><p>${html(free)}</p>${JSON.stringify(free)}`, [set]), []);
  assert.deepEqual(lockedPromptsIn(JSON.stringify(publicView(set)), [set]), []);
  assert.deepEqual(lockedPromptsIn(JSON.stringify(set), [set]).map((h) => h.question), ['q2', 'q3']);
  assert.deepEqual(lockedPromptsIn('', [set]), []);
});

test('generate-questions: writes a draft with no questions, only where it is told, and never under content/questions/', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ei-gen-'));
  const input = { id: 'new-set', scope: 'hospital', hospitalId: 'some-hospital', title: 'Some Hospital, hospital-wide',
    sources: [{ id: 'careers', url: 'https://example.org/careers', title: 'Careers', fetched_on: '2026-12-01', label: 'its careers page', text: 'PAGE-TEXT-NOT-KEPT' }] };
  writeFileSync(join(dir, 'sources.json'), JSON.stringify(input));
  const before = loadQuestionSets({ includeSamples: true }).map((s) => s.id);
  const run = (...args) => spawnSync(process.execPath, [root + 'scripts/generate-questions.mjs', ...args], { encoding: 'utf8', cwd: dir });

  const printed = run(join(dir, 'sources.json'));
  assert.equal(printed.status, 0, printed.stderr);
  const draft = JSON.parse(printed.stdout);
  assert.deepEqual([draft.draft, draft.status, draft.questions, draft.id, draft.sample], [true, 'draft', [], 'new-set', undefined]);
  assert.match(draft.warning, /^DRAFT\./);
  assert.match(printed.stderr, /WARNING: DRAFT\.[\s\S]*nothing was published/);
  assert.deepEqual(draft.sources, [{ id: 'careers', url: 'https://example.org/careers', title: 'Careers', fetched_on: '2026-12-01', label: 'its careers page' }]);
  assert.deepEqual(validateQuestionSet(draft), []);
  assert.deepEqual(setsForBuild([draft], 'preview'), [], 'a draft is in no build');

  const written = run(join(dir, 'sources.json'), '--out', join(dir, 'drafts/new-set.json'));
  assert.equal(written.status, 0, written.stderr);
  assert.equal(written.stdout, '');
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'drafts/new-set.json'), 'utf8')), draft);
  assert.equal(run().status, 1);
  assert.equal(run(join(dir, 'sources.json'), '--out').status, 1);
  assert.equal(run(join(dir, 'missing.json')).status, 1);

  assert.deepEqual(loadQuestionSets({ includeSamples: true }).map((s) => s.id), before, 'content/questions/ is untouched');
  assert.equal(existsSync(root + 'content/questions/new-set.json'), false);
  assert.doesNotMatch(readFileSync(root + 'scripts/generate-questions.mjs', 'utf8'), /\bfetch\(|node:https?|node:net|XMLHttpRequest/, 'the generator makes no network call');
  rmSync(dir, { recursive: true, force: true });
});

// ---------- The pass ----------
test('hasPass matches every case in shared/fixtures/entitlement.json', () => {
  const { cases } = json('shared/fixtures/entitlement.json');
  assert.ok(cases.length >= 8);
  assert.equal(new Set(cases.map((c) => c.name)).size, cases.length, 'case names are unique');
  for (const c of cases) assert.equal(hasPass(c.rows), c.hasPass, c.name);
  assert.ok(cases.some((c) => c.hasPass) && cases.some((c) => !c.hasPass));
});
