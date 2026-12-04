// Practice-question sets: the files under content/questions/. Used by the site build, the D1 seed script and
// the tests. The full sets (with locked prompts) stay in the repo and on the server. Everything written for the
// public goes through publicView() in assets/rules.js. See content/questions/README.md.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { CATEGORY_ORDER, freeCount, isShowable, publicView } from '../assets/rules.js';
import { isIsoDate } from '../assets/logic.js';

const REPO_ROOT = new URL('../', import.meta.url).pathname;
const SETS_DIR = 'content/questions';
const SAMPLE_DIR = 'sample';
export const FORMATS = Object.freeze(['star', 'scenario', 'prioritization', 'open']);
/** Scopes: one posting, one hospital, or general (every posting; no hospital or posting id). */
export const SCOPES = Object.freeze(['posting', 'hospital', 'general']);
/** Where the public index goes inside dist/. One owner, so the build, the pages and the tests cannot disagree. */
export const QUESTIONS_INDEX_PATH = 'questions/v1/index.json';

/**
 * Problems with one question set (architecture 6.1 and 6.2). An empty list means the set is valid.
 * A set with fewer than 3 questions is valid, but it has no free sample and is not shown anywhere.
 * @returns {string[]}
 */
export function validateQuestionSet(set) {
  if (!set || typeof set !== 'object' || Array.isArray(set)) return ['a set must be a JSON object'];
  const problems = [];
  const need = (ok, message) => { if (!ok) problems.push(message); };
  const text = (v) => typeof v === 'string' && v.trim() !== '';
  const slug = (v) => text(v) && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v);
  const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  need(slug(set.id), 'id must be a slug (lowercase letters, digits and dashes)');
  need(SCOPES.includes(set.scope), 'scope must be "posting", "hospital" or "general"');
  if (set.scope === 'general') need(set.hospitalId === undefined && set.postingId === undefined, 'a general set must not carry hospitalId or postingId');
  else need(slug(set.hospitalId), 'hospitalId is needed (the hospital id the feed uses)');
  if (set.scope === 'posting') need(slug(set.postingId), 'a posting set needs postingId (the posting id the feed uses)');
  if (set.scope === 'hospital') need(set.postingId === undefined, 'a hospital set must not carry postingId');
  need(text(set.title), 'title is needed');
  need(isIsoDate(set.generatedOn), 'generatedOn must be a date (YYYY-MM-DD)');
  need(['draft', 'published'].includes(set.status), 'status must be "draft" or "published"');
  need(!('sample' in set) || set.sample === true, 'sample may only be true (leave it out otherwise)');
  need(!(set.sample === true && set.status === 'published'), 'a sample set is never published: keep its status "draft"');

  need(Array.isArray(set.sources), 'sources must be a list of source records');
  const sourceIds = new Set();
  (Array.isArray(set.sources) ? set.sources : []).forEach((s, i) => {
    const where = `source ${i + 1}`;
    if (!record(s)) { problems.push(`${where}: must be an object`); return; }
    need(text(s.id) && !sourceIds.has(s.id), `${where}: id is needed and must be unique in the set`);
    need(text(s.url) && /^https:\/\/[^\s/]+/.test(s.url), `${where}: url must be an https link`);
    need(text(s.title), `${where}: title is needed`);
    need(isIsoDate(s.fetched_on), `${where}: fetched_on must be a date (YYYY-MM-DD)`);
    need(text(s.label), `${where}: label is needed (the words shown in the "Sourced from" list)`);
    sourceIds.add(s.id);
  });

  need(Array.isArray(set.questions), 'questions must be a list');
  const questions = Array.isArray(set.questions) ? set.questions : [];
  const questionIds = new Set();
  questions.forEach((q, i) => {
    const where = `question ${i + 1}`;
    if (!record(q)) { problems.push(`${where}: must be an object`); return; }
    need(text(q.id) && !questionIds.has(q.id), `${where}: id is needed and must be unique in the set`);
    need(CATEGORY_ORDER.includes(q.category), `${where}: category must be one of ${CATEGORY_ORDER.join(', ')}`);
    need(FORMATS.includes(q.format), `${where}: format must be one of ${FORMATS.join(', ')}`);
    need(text(q.prompt), `${where}: prompt is needed`);
    need(typeof q.free === 'boolean', `${where}: free must be true or false`);
    need(q.tips === undefined || (Array.isArray(q.tips) && q.tips.length > 0 && q.tips.every(text)), `${where}: tips, when given, must be a list of short texts`);
    if (!record(q.from)) { problems.push(`${where}: from is needed, as { source, note }`); return; }
    need(sourceIds.has(q.from.source), `${where}: from.source "${q.from.source}" is not one of this set's sources`);
    need(text(q.from.note), `${where}: from.note is needed (the words shown after "Sourced from:")`);
    questionIds.add(q.id);
  });

  const n = questions.length;
  const free = questions.filter((q) => record(q) && q.free === true).length;
  need(free === freeCount(n), `${free} question(s) marked free, a set of ${n} must have exactly ${freeCount(n)}`);
  return problems;
}

/** Every .json file under dir, in a fixed order. */
function jsonFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .flatMap((entry) => (entry.isDirectory() ? jsonFiles(join(dir, entry.name)) : entry.name.endsWith('.json') ? [join(dir, entry.name)] : []));
}

/**
 * Reads content/questions/**.json. Throws, naming the file and each problem, if any set is invalid.
 * Sets marked "sample": true are left out unless includeSamples is true. Drafts are returned: the caller
 * decides what ships with setsForBuild().
 * @returns {object[]} full sets, locked prompts included. Never write one of these into dist/.
 */
export function loadQuestionSets({ root = REPO_ROOT, includeSamples = false } = {}) {
  const dir = join(root, SETS_DIR);
  const sets = [];
  const fileOf = new Map(); // set id -> the file that holds it
  for (const file of jsonFiles(dir)) {
    const name = join(SETS_DIR, relative(dir, file));
    let set;
    try { set = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${name}: not valid JSON (${e.message})`); }
    const problems = validateQuestionSet(set);
    if (problems.length) throw new Error(`${name}: not a valid question set:\n  ${problems.join('\n  ')}`);
    if (fileOf.has(set.id)) throw new Error(`${name}: set id "${set.id}" is already used by ${fileOf.get(set.id)}`);
    fileOf.set(set.id, name);
    // The folder and the flag must agree, so a sample cannot lose its flag and pass as a real set.
    const inSampleFolder = relative(dir, file).split(sep)[0] === SAMPLE_DIR;
    if (inSampleFolder !== (set.sample === true)) throw new Error(`${name}: a set under ${SETS_DIR}/${SAMPLE_DIR}/ must say "sample": true, and a sample set must live there`);
    if (set.sample === true && !includeSamples) continue;
    sets.push(set);
  }
  return sets;
}

/** The sets a build may show (architecture 6.4): published sets, plus sample sets in a preview. A main build never gets a sample. */
export function setsForBuild(sets, mode) {
  return sets.filter((set) => (set.sample === true ? mode === 'preview' : set.status === 'published'));
}

/**
 * The public index: public views only. A set with fewer than 3 questions is left out.
 * generated_on is the newest set's date (null with no sets), so the file only changes when a set does.
 */
export function questionsIndex(sets) {
  const shown = sets.filter((set) => isShowable(set.questions.length));
  return { schema: 1, generated_on: shown.map((set) => set.generatedOn).sort().pop() ?? null, sets: shown.map((set) => publicView(set)) };
}

/**
 * Totals for the copy ("23 sets, 230 questions, 92 free"), from public views. Sample sets are left out: they are
 * placeholders a preview shows with a SAMPLE tag, never part of what the pass opens.
 * freeEach is the smallest free sample of any set, so "{freeEach} free questions in every set" stays true.
 */
export function questionCounts(views) {
  const sets = views.filter((s) => s.sample !== true);
  const total = sets.reduce((n, s) => n + s.total, 0);
  const free = sets.reduce((n, s) => n + s.free.length, 0);
  return { sets: sets.length, total, free, locked: total - free, freeEach: sets.length ? Math.min(...sets.map((s) => s.free.length)) : 0 };
}

// Letters and digits only, with the escapes an HTML or JSON file adds turned back into spaces first.
const flat = (s) => String(s).replace(/&(#39|#x27|apos|quot|amp|lt|gt|nbsp);/gi, ' ').replace(/\\[nrt"'\\/]/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();

/**
 * Locked prompts of `sets` found in `text`, however the file wrote them (HTML entities, JSON escapes, spacing).
 * @returns {{ set: string, question: string }[]} ids only, so a build log never repeats a locked prompt
 */
export function lockedPromptsIn(text, sets) {
  const hay = flat(text);
  return sets.flatMap((set) => set.questions
    .filter((q) => q.free !== true && hay.includes(flat(q.prompt)))
    .map((q) => ({ set: set.id, question: q.id })));
}

// ---------------------------------------------------------------- the interview guide and the app's bundle
const GUIDE_FILE = 'content/pass/interview-guide.json';

/** Problems with the interview guide. An empty list means it is valid. */
export function validateGuide(guide) {
  if (!guide || typeof guide !== 'object' || Array.isArray(guide)) return ['the guide must be a JSON object'];
  const problems = [];
  const need = (ok, message) => { if (!ok) problems.push(message); };
  const text = (v) => typeof v === 'string' && v.trim() !== '';
  need(guide.id === 'interview-guide', 'id must be "interview-guide"');
  need(text(guide.title), 'title is needed');
  need(isIsoDate(guide.updatedOn), 'updatedOn must be a date (YYYY-MM-DD)');
  need(Array.isArray(guide.sections) && guide.sections.length > 0, 'sections must be a non-empty list');
  const ids = new Set();
  (Array.isArray(guide.sections) ? guide.sections : []).forEach((section, i) => {
    const where = `section ${i + 1}`;
    need(text(section?.id) && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(section.id) && !ids.has(section.id), `${where}: id must be a unique slug`);
    need(text(section?.heading), `${where}: heading is needed`);
    need(Array.isArray(section?.blocks) && section.blocks.length > 0, `${where}: blocks must be a non-empty list`);
    (Array.isArray(section?.blocks) ? section.blocks : []).forEach((b, j) => {
      const one = b && typeof b === 'object' && Object.keys(b).length === 1;
      need(one && (text(b.text) || (Array.isArray(b.list) && b.list.length > 0 && b.list.every(text))), `${where}, block ${j + 1}: must be { "text": "..." } or { "list": ["...", ...] }`);
    });
    ids.add(section?.id);
  });
  return problems;
}

/** Reads content/pass/interview-guide.json. Throws, naming each problem, if it is invalid. */
export function loadGuide({ root = REPO_ROOT } = {}) {
  let guide;
  try { guide = JSON.parse(readFileSync(join(root, GUIDE_FILE), 'utf8')); } catch (e) { throw new Error(`${GUIDE_FILE}: not readable JSON (${e.message})`); }
  const problems = validateGuide(guide);
  if (problems.length) throw new Error(`${GUIDE_FILE}: not a valid guide:\n  ${problems.join('\n  ')}`);
  return guide;
}

/** The one guide section anyone may read: "Before the interview". The other sections stay behind the pass. */
export const FREE_GUIDE_SECTION = 'prepare';

/** What the public /guide page may show: every heading, and the blocks of the free section only. */
export function guideOutline(guide) {
  if (!guide.sections.some((s) => s.id === FREE_GUIDE_SECTION)) throw new Error(`${GUIDE_FILE}: the free section "${FREE_GUIDE_SECTION}" is missing`);
  return { updatedOn: guide.updatedOn, sections: guide.sections.map((s) => (s.id === FREE_GUIDE_SECTION ? { id: s.id, heading: s.heading, blocks: s.blocks } : { id: s.id, heading: s.heading })) };
}

/** Ids of the locked guide sections whose text is found in `text`, however the file wrote it. */
export function lockedGuideIn(text, guide) {
  const hay = flat(text);
  return guide.sections.filter((s) => s.id !== FREE_GUIDE_SECTION
    && s.blocks.some((b) => (b.list || [b.text]).some((t) => hay.includes(flat(t))))).map((s) => s.id);
}

/**
 * What the iPhone app bundles: every published, showable set in full, and the guide. The app opens them only
 * with an active pass, so a purchase works with no server. Never write this into dist/: it holds locked prompts.
 */
export function passContent(sets, guide) {
  return { schema: 1, sets: setsForBuild(sets, 'main').filter((set) => isShowable(set.questions.length)), guide };
}
