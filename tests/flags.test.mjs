import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveBuild, releaseProblems, isHeatmapOn } from '../scripts/flags.mjs';
import { buildFeed } from '../assets/logic.js';
import { feedProblems } from '../scripts/gen-shared.mjs';
import { QUESTIONS_INDEX_PATH, loadQuestionSets, setsForBuild, questionsIndex, lockedPromptsIn } from '../scripts/questions.mjs';
import { buildSite, builtFiles } from './helpers/builds.mjs';

const ON = { pass: true, questions: true, signup: true };
const OFF = { pass: false, questions: false, signup: false };
const NODE = ['/usr/local/bin/node', '/repo/scripts/build-dist.mjs'];

// ---------- resolveBuild ----------
test('a plain local build is main with every flag off', () => {
  assert.deepEqual(resolveBuild({}, NODE), { mode: 'main', flags: OFF });
  assert.deepEqual(resolveBuild({}, [...NODE, '--out', '/tmp/x', '--allow-stale']), { mode: 'main', flags: OFF });
  assert.deepEqual(resolveBuild(), { mode: 'main', flags: OFF });
});

test('Cloudflare: any branch other than main is a preview with every flag on, main is main with every flag off', () => {
  assert.deepEqual(resolveBuild({ CF_PAGES: '1', CF_PAGES_BRANCH: 'feat/extern-insider-pass' }, NODE), { mode: 'preview', flags: ON });
  assert.deepEqual(resolveBuild({ CF_PAGES: '1', CF_PAGES_BRANCH: 'main' }, NODE), { mode: 'main', flags: OFF });
  // the rule the build already used: on Cloudflare with no branch name is a preview
  assert.deepEqual(resolveBuild({ CF_PAGES: '1' }, NODE), { mode: 'preview', flags: ON });
  // a branch name alone, off Cloudflare, says nothing
  assert.deepEqual(resolveBuild({ CF_PAGES_BRANCH: 'feat/x' }, NODE), { mode: 'main', flags: OFF });
  assert.deepEqual(resolveBuild({ CF_PAGES: 'true', CF_PAGES_BRANCH: 'feat/x' }, NODE), { mode: 'main', flags: OFF });
});

test('--preview forces a preview, on any branch', () => {
  assert.deepEqual(resolveBuild({}, [...NODE, '--preview']), { mode: 'preview', flags: ON });
  assert.deepEqual(resolveBuild({ CF_PAGES: '1', CF_PAGES_BRANCH: 'main' }, [...NODE, '--preview']), { mode: 'preview', flags: ON });
});

test('launch turns the flags on and leaves the mode at main', () => {
  assert.deepEqual(resolveBuild({ EI_LAUNCH: '1' }, NODE), { mode: 'main', flags: ON });
  assert.deepEqual(resolveBuild({}, [...NODE, '--launch']), { mode: 'main', flags: ON });
  assert.deepEqual(resolveBuild({ CF_PAGES: '1', CF_PAGES_BRANCH: 'main', EI_LAUNCH: '1' }, NODE), { mode: 'main', flags: ON });
  // a preview stays a preview
  assert.deepEqual(resolveBuild({ CF_PAGES: '1', CF_PAGES_BRANCH: 'feat/x', EI_LAUNCH: '1' }, NODE), { mode: 'preview', flags: ON });
  assert.deepEqual(resolveBuild({}, [...NODE, '--preview', '--launch']), { mode: 'preview', flags: ON });
});

test('only EI_LAUNCH=1 launches: any other value leaves the flags off', () => {
  for (const v of ['', '0', 'true', 'yes', 'on', ' 1', '1 ', undefined]) assert.deepEqual(resolveBuild({ EI_LAUNCH: v }, NODE), { mode: 'main', flags: OFF }, JSON.stringify(v));
});

test('each call returns its own objects, with exactly the three flags', () => {
  const a = resolveBuild({}, NODE);
  a.flags.pass = true;
  assert.deepEqual(resolveBuild({}, NODE).flags, OFF);
  assert.deepEqual(Object.keys(resolveBuild({}, ['--preview']).flags), ['pass', 'questions', 'signup']);
});

test('the heatmap is on only with its switch and a PostHog key, in any mode, and never from a preview or a launch', () => {
  const KEY = { POSTHOG_KEY: 'phc_test' };
  assert.equal(isHeatmapOn({ ...KEY, EI_HEATMAP: '1' }, NODE), true);
  assert.equal(isHeatmapOn(KEY, [...NODE, '--heatmap']), true);
  for (const [env, argv] of [[{}, NODE], [KEY, NODE], [{ EI_HEATMAP: '1' }, NODE], [{}, [...NODE, '--heatmap']], [{ EI_HEATMAP: '1', POSTHOG_KEY: '  ' }, NODE],
    [{ ...KEY, EI_HEATMAP: 'true' }, NODE], [KEY, [...NODE, '--preview', '--launch']], [{ ...KEY, CF_PAGES: '1', CF_PAGES_BRANCH: 'feat/x', EI_LAUNCH: '1' }, NODE]]) {
    assert.equal(isHeatmapOn(env, argv), false, JSON.stringify([env, argv.slice(2)]));
  }
  assert.equal(isHeatmapOn(), false);
  assert.deepEqual(resolveBuild({ ...KEY, EI_HEATMAP: '1' }, NODE), { mode: 'main', flags: OFF }, 'the heatmap turns no launch flag on');
});

// ---------- releaseProblems: what stops a main build ----------
const root = new URL('../', import.meta.url).pathname;
const json = (p) => JSON.parse(readFileSync(root + p, 'utf8'));
const contract = json('shared/contract.json');
const data = json('data/hospitals.json');
// The contract as it will be once the owner has filled in the address and the legal pages are approved.
const READY = { ...contract, legal: { ...contract.legal, draft: false } };
const PENDING_ADDRESS = { postal: '[postal address pending: street line needed, postal code L7A 5B1]', pending: true };
const MAIN = { mode: 'main', flags: OFF };
const LAUNCH = { mode: 'main', flags: ON };
const only = (flag) => ({ mode: 'main', flags: { ...OFF, [flag]: true } });

test('releaseProblems: a preview and a main build with the flags off are never stopped', () => {
  assert.deepEqual([contract.address.pending, contract.legal.draft], [false, false], 'the address is filled in and the owner took the legal pages out of draft (4 Dec 2026)');
  assert.deepEqual(releaseProblems({ mode: 'preview', flags: ON }, contract, [{ id: 's', sample: true }]), []);
  assert.deepEqual(releaseProblems(MAIN, contract, []), []);
  assert.deepEqual(releaseProblems(LAUNCH, READY, [{ id: 'real' }]), []);
});

test('releaseProblems: signup on main needs the postal address, and the message names the street line and the fix', () => {
  const [problem, ...rest] = releaseProblems(only('signup'), { ...READY, address: PENDING_ADDRESS });
  assert.deepEqual(rest, []);
  assert.match(problem, /postal address is pending: the street line is missing/);
  assert.match(problem, /address\.postal in shared\/contract\.json and set address\.pending to false/);
  // the address is only needed where a signup form is shown
  assert.deepEqual(releaseProblems(only('pass'), { ...READY, address: PENDING_ADDRESS }), []);
  assert.deepEqual(releaseProblems(only('questions'), { ...READY, address: PENDING_ADDRESS }), []);
  // a missing value is not "ready"
  assert.equal(releaseProblems(only('signup'), { ...READY, address: undefined }).length, 1);
  assert.equal(releaseProblems(only('signup'), { ...READY, address: { postal: 'x' } }).length, 1);
});

test('releaseProblems: any flag on main needs the legal pages out of draft', () => {
  for (const flag of ['pass', 'questions', 'signup']) {
    const problems = releaseProblems(only(flag), { ...READY, legal: { ...contract.legal, draft: true } });
    assert.equal(problems.length, 1, flag);
    assert.match(problems[0], /privacy and terms pages are still drafts.*set legal\.draft to false in shared\/contract\.json/, flag);
  }
  assert.equal(releaseProblems(only('pass'), { ...READY, legal: undefined }).length, 1);
  assert.deepEqual(releaseProblems(LAUNCH, contract), [], 'the committed contract may launch');
  assert.equal(releaseProblems(LAUNCH, { ...contract, legal: { ...contract.legal, draft: true } }).length, 1, 'a draft flag still stops it');
});

test('releaseProblems: a sample set in a main build is named, with or without flags', () => {
  const sets = [{ id: 'real' }, { id: 'made-up', sample: true }];
  for (const build of [MAIN, LAUNCH]) {
    const problems = releaseProblems(build, READY, sets);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /sample question sets in a main build: made-up\. .*setsForBuild/);
  }
});

// ---------- The built site, by mode ----------
const allSets = loadQuestionSets({ includeSamples: true }); // full sets, sample ones included
const sampleSets = allSets.filter((s) => s.sample === true);
const publishedSets = allSets.filter((s) => s.sample !== true);
const read = (out, file) => readFileSync(join(out, file), 'utf8');
// Undo the escapes an HTML or JSON file adds, so a plain search finds a prompt however it was written.
const plain = (text) => text.replace(/&#39;|&#x27;|&apos;|\\u0027/g, "'").replace(/&quot;|\\"/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const tmp = mkdtempSync(join(tmpdir(), 'ei-flags-'));
writeFileSync(join(tmp, 'ready.json'), JSON.stringify(READY));
writeFileSync(join(tmp, 'address-only.json'), JSON.stringify({ ...READY, legal: contract.legal }));
// Each kind of build runs once and is shared by the tests below.
const builds = {};
const site = (name, options) => (builds[name] ??= buildSite(options));
const mainSite = () => site('main', { mode: 'main' });
const previewSite = () => site('preview', { mode: 'preview' });
const launchedSite = () => site('launched', { mode: 'launch', extraEnv: { ET_CONTRACT: join(tmp, 'ready.json') } });
after(() => { for (const dir of [tmp, ...Object.values(builds).map((b) => b.out)]) rmSync(dir, { recursive: true, force: true }); });

test('a main build without launch: the feed is there, nothing from the flagged features is', () => {
  const { out, code, stdout, stderr } = mainSite();
  assert.equal(code, 0, stderr);
  assert.match(stdout, /mode main; flags pass off, questions off, signup off/);
  const files = builtFiles(out);
  assert.deepEqual(files.filter((f) => f.startsWith('questions')), [], 'no questions output');
  // everything the site shipped before is still there
  for (const f of ['index.html', '404.html', 'what-is-a-clinical-extern-ontario.html', 'guides.html', 'data/hospitals.json', 'assets/home.js', 'assets/logic.js', 'assets/styles.css', 'assets/config.js', 'robots.txt', 'sitemap.xml', 'llms.txt', '_headers', '_redirects']) assert.ok(files.includes(f), f);
  // the feed: not behind a flag, the documented shape, and exactly what buildFeed gives for the build day
  const feed = JSON.parse(read(out, 'feed/v1/postings.json'));
  assert.deepEqual(feedProblems(feed), []);
  assert.deepEqual(feed, buildFeed(data, data.dataset_checked, { freshDays: contract.feed.freshDays, maxApplyHostLength: contract.feed.maxApplyHostLength, siteUrl: contract.brand.siteUrl }));
  assert.deepEqual(feed.postings.map((p) => p.id), JSON.parse(read(out, 'data/hospitals.json')).entries.map((e) => e.id));
  assert.equal('sample' in feed, false);
  assert.doesNotMatch(read(out, 'feed/v1/postings.json'), /JobPosting/);
});

test('a preview build has the feed and the questions index, with the sample sets as public views', () => {
  const { out, code, stdout, stderr } = previewSite();
  assert.equal(code, 0, stderr);
  assert.match(stdout, new RegExp(`mode preview; flags pass ON, questions ON, signup ON; question sets shown: ${publishedSets.length + 2} \\(sample sets, preview only\\)`));
  assert.deepEqual(JSON.parse(read(out, 'feed/v1/postings.json')), JSON.parse(read(mainSite().out, 'feed/v1/postings.json')), 'the feed does not depend on the mode');
  const index = JSON.parse(read(out, QUESTIONS_INDEX_PATH));
  assert.deepEqual(index, questionsIndex(setsForBuild(allSets, 'preview')));
  assert.deepEqual(index.sets.filter((s) => s.sample).map((s) => [s.id, s.sample, s.total, s.free.length]), [['sunnybrook-hospital', true, 9, 4], ['sunnybrook-medicine', true, 12, 5]]);
  for (const view of index.sets) assert.deepEqual(Object.keys(view), ['id', 'scope', ...(view.scope === 'general' ? [] : ['hospitalId']), ...(view.scope === 'posting' ? ['postingId'] : []), 'title', 'generatedOn', ...(view.sample ? ['sample'] : []), 'sources', 'total', 'free', 'locked'], view.id);
  // besides draft guides, a preview adds only the files of the flagged features
  const extra = builtFiles(out).filter((f) => !builtFiles(mainSite().out).includes(f) && !f.startsWith('guides/'));
  assert.ok(extra.includes(QUESTIONS_INDEX_PATH));
  assert.deepEqual(extra.filter((f) => !/^(questions|email|pass|practice|privacy|terms|sign-in|guide)([./]|$)|^assets\/(site|email|pass|signin|practice|questions|guide)\.js$/.test(f)), []);
});

test('a main launch build of the committed contract succeeds now that the address is in and the legal pages are out of draft', () => {
  for (const options of [{ mode: 'launch' }, { mode: 'main', extraEnv: { EI_LAUNCH: '1' } }]) {
    const { out, code, stderr } = buildSite(options);
    assert.equal(code, 0, `${JSON.stringify(options)} ${stderr}`);
    assert.equal(existsSync(join(out, 'terms.html')), true);
    assert.equal(read(out, 'terms.html').includes(contract.legal.draftBanner), false, 'no draft banner on the terms page');
    rmSync(out, { recursive: true, force: true });
  }
});

test('a main build never contains a sample set, launched or not', () => {
  assert.equal(sampleSets.length, 2);
  const launched = launchedSite();
  assert.equal(launched.code, 0, launched.stderr);
  assert.match(launched.stdout, new RegExp(`mode main; flags pass ON, questions ON, signup ON; question sets shown: ${publishedSets.length}\\n`));
  // launched: the index holds the published sets only
  assert.deepEqual(JSON.parse(read(launched.out, QUESTIONS_INDEX_PATH)).sets.map((s) => s.id), publishedSets.map((s) => s.id));
  for (const { out } of [mainSite(), launched]) {
    for (const file of builtFiles(out)) {
      const text = plain(read(out, file));
      for (const set of sampleSets) {
        assert.ok(!text.includes(set.id), `${file} names the sample set ${set.id}`);
        for (const q of set.questions) assert.ok(!text.includes(q.prompt), `${file} has a prompt of the sample set ${set.id} (${q.id})`);
      }
    }
  }
  // the same search does find the free sample in a preview, so it is not blind
  const previewIndex = plain(read(previewSite().out, QUESTIONS_INDEX_PATH));
  for (const set of sampleSets) for (const q of set.questions.filter((x) => x.free)) assert.ok(previewIndex.includes(q.prompt), `${set.id} ${q.id}`);
});

test('no locked prompt is in any built file, in any mode', () => {
  const locked = allSets.flatMap((set) => set.questions.filter((q) => q.free !== true).map((q) => ({ set: set.id, id: q.id, prompt: q.prompt })));
  assert.equal(locked.length, allSets.reduce((n, set) => n + set.questions.length - set.questions.filter((q) => q.free).length, 0));
  assert.ok(locked.length > 12, 'the published sets are checked too, not only the samples');
  for (const [name, { out, code, stderr }] of Object.entries({ main: mainSite(), preview: previewSite(), launched: launchedSite() })) {
    assert.equal(code, 0, stderr);
    const files = builtFiles(out);
    assert.ok(files.length >= 20, name);
    for (const file of files) {
      const text = read(out, file);
      assert.deepEqual(lockedPromptsIn(text, allSets), [], `${name}: ${file}`);
      for (const q of locked) assert.ok(!plain(text).includes(q.prompt), `${name}: ${file} has the locked prompt ${q.set} ${q.id}`);
      // question ids repeat across sets (q1, q2...), so the id check is per set
      if (file === QUESTIONS_INDEX_PATH) {
        for (const view of JSON.parse(text).sets) {
          const lockedIds = locked.filter((q) => q.set === view.id).map((q) => q.id);
          assert.deepEqual(view.free.filter((q) => lockedIds.includes(q.id)), [], `${name}: the index has a locked id of ${view.id}`);
        }
      }
    }
  }
});

test('the build stops if locked text gets into a file, whichever set it comes from', () => {
  const lockedQuestion = sampleSets.find((s) => s.id === 'sunnybrook-medicine').questions.find((q) => q.id === 'q10');
  assert.equal(lockedQuestion.free, false);
  // put a locked prompt where the build will print it: a listing's program name
  const leaky = { ...data, entries: data.entries.map((e, i) => (i === 0 ? { ...e, program_name: lockedQuestion.prompt } : e)) };
  // main does not show the sample sets, and their locked text is still watched for
  for (const mode of ['preview', 'main']) {
    const { out, code, stderr } = buildSite({ mode, data: leaky });
    assert.equal(code, 1, mode);
    assert.match(stderr, /BUILD FAILED: \S+ contains locked question text \(sunnybrook-medicine q10\)\. Only the public view may be written into dist\/\. Fix: pass the set through publicView\(\)/, mode);
    assert.ok(!stderr.includes(lockedQuestion.prompt), 'the message does not repeat the prompt');
    rmSync(out, { recursive: true, force: true });
  }
  // a free prompt in the same place is fine
  const free = sampleSets[0].questions.find((q) => q.free);
  const ok = buildSite({ mode: 'preview', data: { ...data, entries: data.entries.map((e, i) => (i === 0 ? { ...e, program_name: free.prompt } : e)) } });
  assert.equal(ok.code, 0, ok.stderr);
  rmSync(ok.out, { recursive: true, force: true });
});
