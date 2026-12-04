// Pure rules for practice-question sets and the pass. No DOM, no network, no imports.
// Shared by the browser, the build, the server and the tests. The iOS app mirrors them and runs the same
// cases from shared/fixtures/free-sample.json and shared/fixtures/entitlement.json.

/** questions.freeMax and questions.minSetSize in shared/contract.json. A browser cannot import JSON, so the
 *  numbers are repeated here and tests/questions.test.mjs fails if the two ever differ. */
export const DEFAULT_LIMITS = Object.freeze({ freeMax: 5, minSetSize: 3 });

/** The order locked rows are listed in, everywhere. */
export const CATEGORY_ORDER = Object.freeze(['behavioural', 'clinical_scenario', 'prioritization', 'motivation']);

/** How many questions of a set of n are free: fewer than half, at most freeMax, none below minSetSize. */
export function freeCount(n, { freeMax = DEFAULT_LIMITS.freeMax, minSetSize = DEFAULT_LIMITS.minSetSize } = {}) {
  return n >= minSetSize ? Math.min(freeMax, Math.floor((n - 1) / 2)) : 0;
}

/** A set with fewer than minSetSize questions is not shown anywhere. */
export function isShowable(n, { minSetSize = DEFAULT_LIMITS.minSetSize } = {}) {
  return n >= minSetSize;
}

/** Locked questions as a count per category, in CATEGORY_ORDER. Categories with nothing locked are left out. */
export function lockedSummary(questions) {
  return CATEGORY_ORDER
    .map(category => ({ category, count: questions.filter(q => q.free !== true && q.category === category).length }))
    .filter(row => row.count > 0);
}

/**
 * What anyone may see of a set without a pass: the free questions in set order, and the locked ones as counts.
 * Only named fields are copied, so a locked prompt, id or source note cannot ride along.
 * Throws if the set breaks the free-sample rule.
 */
export function publicView(set, limits) {
  const questions = set.questions || [];
  const n = questions.length;
  if (!isShowable(n, limits)) throw new Error(`${set.id}: a set with ${n} question(s) is too small to show`);
  const free = questions.filter(q => q.free === true);
  const want = freeCount(n, limits);
  if (free.length !== want) throw new Error(`${set.id}: ${free.length} question(s) marked free, a set of ${n} must have exactly ${want}`);
  const locked = lockedSummary(questions);
  const lockedTotal = locked.reduce((sum, row) => sum + row.count, 0);
  if (free.length + lockedTotal !== n) throw new Error(`${set.id}: a question has a category outside ${CATEGORY_ORDER.join(', ')}`);
  return {
    id: set.id,
    scope: set.scope,
    ...(set.hospitalId !== undefined && { hospitalId: set.hospitalId }),
    ...(set.postingId !== undefined && { postingId: set.postingId }),
    title: set.title,
    generatedOn: set.generatedOn,
    ...(set.sample === true && { sample: true }),
    sources: (set.sources || []).map(s => ({ id: s.id, url: s.url, title: s.title, fetched_on: s.fetched_on, label: s.label })),
    total: n,
    free: free.map(q => ({ id: q.id, category: q.category, format: q.format, prompt: q.prompt, ...(Array.isArray(q.tips) && { tips: [...q.tips] }), from: { source: q.from.source, note: q.from.note }, free: true })),
    locked,
  };
}

/** The pass is on when at least one purchase row was granted and has not been revoked. */
export function hasPass(rows) {
  return rows.some(r => r.grantedAt != null && r.revokedAt == null);
}
