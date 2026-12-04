// Usage:
//   node scripts/gen-shared.mjs           write the generated files under shared/
//   node scripts/gen-shared.mjs --check   write nothing; exit 1 if a committed file is out of date
//
// The files are read by the website tests and by the iOS app's tests, so both run the same cases.
// Run it after any change to data/hospitals.json, shared/contract.json or the rules in assets/.
//   shared/fixtures/free-sample.json    generated: n -> free count, n = 0..200
//   shared/fixtures/feed-rules.json     generated: displayState cases
//   shared/generated/postings.json      generated: the feed as of the data's last full check (the app's bundled copy)
//   shared/generated/contract.js        generated: shared/contract.json as a JS module (Cloudflare's Functions bundler cannot read `import ... with { type: 'json' }`)
//   shared/generated/questions-index.json  generated: public views of the published question sets (never a sample set)
//   shared/generated/pass-content.json  generated: the published sets in full and the interview guide, bundled in the iPhone app
//   shared/generated/guide.js           generated: the interview guide as a JS module, for the server's /api/guide
//   shared/fixtures/v31-feed.json       hand-written sample feed; only its shape is checked here
//   shared/fixtures/entitlement.json    hand-written; checked by tests/questions.test.mjs
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { freeCount, isShowable } from '../assets/rules.js';
import { buildFeed, displayState, isIsoDate } from '../assets/logic.js';
import { loadQuestionSets, setsForBuild, questionsIndex, loadGuide, passContent } from './questions.mjs';

const root = new URL('../', import.meta.url).pathname;
const readJson = (path) => JSON.parse(readFileSync(root + path, 'utf8'));
const plusDays = (iso, n) => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };

/** One case per line, so a changed case is a one-line diff. */
const caseFile = (head, cases) => `{\n${Object.entries(head).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)},\n`).join('')} "cases": [\n${cases.map((c) => '  ' + JSON.stringify(c)).join(',\n')}\n ]\n}\n`;

function freeSampleFixture(contract) {
  const cases = [];
  for (let n = 0; n <= 200; n++) cases.push({ n, free: freeCount(n, contract.questions), showable: isShowable(n, contract.questions) });
  return caseFile({}, cases);
}

// ---------------------------------------------------------------- feed shape
const HOSPITAL_KEYS = ['id', 'name', 'short_name', 'initials', 'city', 'region', 'last_checked', 'check_method', 'fresh_until'];
const POSTING_KEYS = ['id', 'hospital_id', 'title', 'unit', 'location', 'type', 'status', 'closes_on', 'closes_at', 'first_seen', 'last_checked', 'check_method', 'fresh_until',
  'apply_url', 'apply_host', 'source_url', 'pay_text', 'positions', 'open_to', 'note', 'links', 'url'];
const DATE_OR_DATETIME = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/;

/** Problems with a feed's shape (architecture 5.1). An empty list means every field has the type clients expect. */
export function feedProblems(feed) {
  const problems = [];
  const text = (v) => typeof v === 'string' && v !== '';
  const textOrNull = (v) => v === null || text(v);
  const when = (v) => text(v) && DATE_OR_DATETIME.test(v) && isIsoDate(v.slice(0, 10));
  const https = (v) => text(v) && /^https:\/\/[^\s/]+/.test(v);
  const slug = (v) => text(v) && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v);
  const sameKeys = (o, keys) => JSON.stringify(Object.keys(o).sort()) === JSON.stringify([...keys].sort());
  const check = (where, rules) => { for (const [ok, message] of rules) if (!ok) problems.push(`${where}: ${message}`); };

  check('feed', [
    [feed.schema === 1, 'schema must be 1'],
    [text(feed.generated_at) && /T.*Z$/.test(feed.generated_at) && !Number.isNaN(Date.parse(feed.generated_at)), 'generated_at must be a UTC datetime'],
    [isIsoDate(feed.as_of), 'as_of must be a date'],
    [when(feed.oldest_check), 'oldest_check must be a date or a datetime with a zone'],
    [Number.isInteger(feed.stale_after_days) && feed.stale_after_days > 0, 'stale_after_days must be a whole number'],
    [!('sample' in feed) || feed.sample === true, 'sample may only be true'],
    [Array.isArray(feed.hospitals) && Array.isArray(feed.postings), 'hospitals and postings must be lists'],
  ]);
  if (problems.length) return problems;

  const hospitalIds = new Set();
  for (const h of feed.hospitals) {
    check(`hospital ${h.id}`, [
      [sameKeys(h, HOSPITAL_KEYS), `keys must be exactly ${HOSPITAL_KEYS.join(', ')}`],
      [slug(h.id) && !hospitalIds.has(h.id), 'id must be a unique slug'],
      [text(h.name) && text(h.short_name), 'name and short_name are needed'],
      [text(h.initials) && /^[A-Z]{1,3}$/.test(h.initials), 'initials must be 1 to 3 capital letters'],
      [textOrNull(h.city) && text(h.region), 'city must be text or null, region text'],
      [when(h.last_checked) && when(h.fresh_until), 'last_checked and fresh_until must be a date or a datetime with a zone'],
      [['manual', 'auto'].includes(h.check_method), 'check_method must be manual or auto'],
    ]);
    hospitalIds.add(h.id);
  }
  const postingIds = new Set();
  for (const p of feed.postings) {
    let host = null;
    try { host = new URL(p.apply_url).hostname.replace(/^www\./, ''); } catch { host = null; }
    check(`posting ${p.id}`, [
      [sameKeys(p, POSTING_KEYS), `keys must be exactly ${POSTING_KEYS.join(', ')}`],
      [slug(p.id) && !postingIds.has(p.id), 'id must be a unique slug'],
      [hospitalIds.has(p.hospital_id), `hospital_id ${p.hospital_id} is not in hospitals`],
      [text(p.title) && textOrNull(p.unit) && textOrNull(p.location), 'title is needed; unit and location must be text or null'],
      [['vacancy', 'talent_pool', 'unstated'].includes(p.type), 'type must be vacancy, talent_pool or unstated'],
      [['open', 'unconfirmed', 'closed'].includes(p.status), 'status must be open, unconfirmed or closed'],
      [p.closes_on === null || isIsoDate(p.closes_on), 'closes_on must be a date or null'],
      [p.status !== 'unconfirmed' || p.closes_on === null, 'an unconfirmed posting never carries a closing date'],
      [p.closes_at === null || (/^([01]\d|2[0-3]):[0-5]\d$/.test(p.closes_at) && p.closes_on !== null), 'closes_at must be HH:MM on a posting with a closing date, or null'],
      [p.first_seen === null || isIsoDate(p.first_seen), 'first_seen must be a date or null'],
      [when(p.last_checked) && when(p.fresh_until), 'last_checked and fresh_until must be a date or a datetime with a zone'],
      [['manual', 'auto'].includes(p.check_method), 'check_method must be manual or auto'],
      [p.apply_url === null || https(p.apply_url), 'apply_url must be https or null'],
      [p.apply_host === null || (p.apply_url !== null && p.apply_host === host), 'apply_host must be the host of apply_url (without www.) or null'],
      [text(p.source_url), 'source_url is needed'],
      [textOrNull(p.pay_text) && textOrNull(p.open_to) && textOrNull(p.note), 'pay_text, open_to and note must be text or null'],
      [p.positions === null || (Number.isInteger(p.positions) && p.positions > 0), 'positions must be a whole number or null'],
      [Array.isArray(p.links) && p.links.every((l) => l && sameKeys(l, ['label', 'url']) && text(l.label) && https(l.url)), 'links must be a list of { label, url } with https urls'],
      [https(p.url) && p.url.endsWith(`/p/${p.id}`), 'url must be https and end in /p/<id>'],
    ]);
    postingIds.add(p.id);
  }
  return problems;
}

// ---------------------------------------------------------------- display-rule cases
/**
 * Cases for displayState, for the JavaScript and the Swift tests. Two groups:
 * - every real posting (the feed as of the data's last full check) on days counted from its own check;
 * - the hand-written v3.1 sample feed on hand-picked edge days. These do not change when the data does.
 */
function feedRulesFixture(feed, sample) {
  if (feed.stale_after_days !== sample.stale_after_days) throw new Error('the sample feed and the data disagree on stale_after_days');
  const cases = [];
  const add = (name, today, posting, hospital) => cases.push({ name, today, posting, hospital, expect: displayState(posting, hospital, today, feed.stale_after_days) });

  for (const p of feed.postings) {
    const h = feed.hospitals.find((x) => x.id === p.hospital_id);
    const day = (n) => plusDays(p.last_checked, n);
    add(`${p.id}: the day it was checked`, day(0), p, h);
    if (p.status === 'open') for (const n of [2, 3, 7]) add(`${p.id}: ${n} days after its check`, day(n), p, h);
    add(`${p.id}: 8 days after its check`, day(8), p, h);
    if (p.closes_on) {
      add(`${p.id}: on its closing date`, p.closes_on, p, h);
      add(`${p.id}: the day after its closing date`, plusDays(p.closes_on, 1), p, h);
    }
  }

  const post = (id) => sample.postings.find((p) => p.id === id);
  const hosp = (p) => sample.hospitals.find((h) => h.id === p.hospital_id);
  const on = (name, today, p, h = hosp(p)) => add(`sample ${name}`, today, p, h);
  const [humber, hhs, medicine, emergency, pool, closed] = ['humber-surgery', 'hhs-paediatrics', 'sunnybrook', 'mackenzie-emergency', 'thp-talent-pool', 'sunnybrook-critical-care'].map(post);
  for (const p of sample.postings) on(`${p.id}: the mock-up day`, sample.as_of, p);
  on('humber-surgery: on its closing date, 0 days left', '2026-12-04', humber);
  on('humber-surgery: the day after its closing date', '2026-12-05', humber);
  on('hhs-paediatrics: last fresh day, 5 days left', '2026-12-04', hhs);
  on('hhs-paediatrics: stale, day count hidden, still open', '2026-12-05', hhs);
  on('hhs-paediatrics: 7 days after the check and its closing date, open', '2026-12-09', hhs);
  on('hhs-paediatrics: 8 days after the check, unconfirmed comes before closed', '2026-12-10', hhs);
  on('mackenzie-emergency: a stated closing time, so no time-not-stated line', '2026-12-04', emergency);
  on('mackenzie-emergency: 8 days after the check, unconfirmed', '2026-12-10', emergency);
  on('thp-talent-pool: a talent pool has no closing date and no day count', '2026-12-04', pool);
  on('thp-talent-pool: stale', '2026-12-05', pool);
  on('thp-talent-pool: 8 days after the check, unconfirmed', '2026-12-10', pool);
  on('sunnybrook-critical-care: closed stays closed for 7 days', '2026-12-09', closed);
  on('sunnybrook-critical-care: 8 days after the check, unconfirmed', '2026-12-10', closed);

  const dateOnly = { last_checked: '2026-12-02', fresh_until: '2026-12-04' };
  on('date-only stamps: fresh on fresh_until', '2026-12-04', { ...medicine, ...dateOnly }, { ...hosp(medicine), ...dateOnly });
  on('date-only stamps: stale the day after fresh_until', '2026-12-05', { ...medicine, ...dateOnly }, { ...hosp(medicine), ...dateOnly });
  on('date-only stamps: 7 days after the check, open', '2026-12-09', { ...medicine, ...dateOnly }, { ...hosp(medicine), ...dateOnly });
  on('date-only stamps: 8 days after the check, unconfirmed', '2026-12-10', { ...medicine, ...dateOnly }, { ...hosp(medicine), ...dateOnly });
  // 03:30 UTC on Dec 3 is 10:30 p.m. on Dec 2 in Ontario. Days count from the Ontario date.
  const utc = { last_checked: '2026-12-03T03:30:00Z', fresh_until: '2026-12-05T03:30:00Z' };
  on('UTC stamps: fresh on the Ontario date of fresh_until', '2026-12-04', { ...medicine, ...utc }, { ...hosp(medicine), ...utc });
  on('UTC stamps: stale the day after the Ontario date of fresh_until', '2026-12-05', { ...medicine, ...utc }, { ...hosp(medicine), ...utc });
  on('UTC stamps: 8 days after the Ontario date of the check, unconfirmed', '2026-12-10', { ...medicine, ...utc }, { ...hosp(medicine), ...utc });
  on('source link is not https: unconfirmed', sample.as_of, { ...medicine, source_url: medicine.source_url.replace(/^https:/, 'http:') });
  on('feed says unconfirmed: unconfirmed, no date', sample.as_of, { ...medicine, status: 'unconfirmed', closes_on: null });
  on('typical window (unstated, unconfirmed, no date): never open', sample.as_of, { ...pool, type: 'unstated', status: 'unconfirmed' });
  on('closing time stated on the closing date', '2026-12-04', { ...humber, closes_at: '17:00' });

  const names = cases.map((c) => c.name);
  if (new Set(names).size !== names.length) throw new Error('feed-rules: case names must be unique');
  return caseFile({ staleAfterDays: feed.stale_after_days }, cases);
}

// ---------------------------------------------------------------- files
/** Path under the repo root -> file text. Throws if the data or the hand-written sample feed has a bad shape. */
export function generatedFiles() {
  const contract = readJson('shared/contract.json');
  const data = readJson('data/hospitals.json');
  const sample = readJson('shared/fixtures/v31-feed.json');
  // As of the last full check, with a fixed timestamp, so the file only changes when the data or the rules do.
  const feed = buildFeed(data, data.dataset_checked, {
    freshDays: contract.feed.freshDays, maxApplyHostLength: contract.feed.maxApplyHostLength, siteUrl: contract.brand.siteUrl,
    generatedAt: `${data.dataset_checked}T00:00:00Z`,
  });
  const problems = [...feedProblems(feed).map((m) => `shared/generated/postings.json: ${m}`), ...feedProblems(sample).map((m) => `shared/fixtures/v31-feed.json: ${m}`)];
  if (sample.sample !== true) problems.push('shared/fixtures/v31-feed.json: must say "sample": true');
  if (problems.length) throw new Error('feed shape problems:\n  ' + problems.join('\n  '));
  const sets = loadQuestionSets();
  const guide = loadGuide();
  return {
    'shared/fixtures/free-sample.json': freeSampleFixture(contract),
    'shared/fixtures/feed-rules.json': feedRulesFixture(feed, sample),
    'shared/generated/contract.js': `// Generated by scripts/gen-shared.mjs from shared/contract.json. Do not edit; change the JSON and run: node scripts/gen-shared.mjs\nexport default ${JSON.stringify(contract, null, 1)};\n`,
    'shared/generated/postings.json': JSON.stringify(feed, null, 1) + '\n',
    // What a main build shows: published sets only. Throws if a file under content/questions/ is invalid.
    'shared/generated/questions-index.json': JSON.stringify(questionsIndex(setsForBuild(sets, 'main')), null, 1) + '\n',
    // Locked prompts and the guide: for the app bundle and the server only. Never copied into dist/.
    'shared/generated/pass-content.json': JSON.stringify(passContent(sets, guide), null, 1) + '\n',
    'shared/generated/guide.js': `// Generated by scripts/gen-shared.mjs from content/pass/interview-guide.json. Do not edit.\nexport default ${JSON.stringify(guide, null, 1)};\n`,
  };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const check = process.argv.includes('--check');
  let files;
  try { files = generatedFiles(); } catch (e) { console.error(`FAILED: ${e.message}`); process.exit(1); }
  const stale = [];
  for (const [path, text] of Object.entries(files)) {
    const current = existsSync(root + path) ? readFileSync(root + path, 'utf8') : null;
    if (current === text) continue;
    if (check) { stale.push(path); continue; }
    mkdirSync(dirname(root + path), { recursive: true });
    writeFileSync(root + path, text);
    console.log(`wrote ${path}`);
  }
  if (stale.length) {
    console.error(`OUT OF DATE: ${stale.join(', ')}. Run: node scripts/gen-shared.mjs`);
    process.exit(1);
  }
  console.log(check ? 'shared files are up to date' : 'shared files written');
}
