// Which kind of build this is and which features it turns on. Pure: the caller hands in the environment and
// the arguments. scripts/build-dist.mjs calls it once and passes the result to the page renderers, so no
// renderer reads the environment itself.
//
//   preview   Cloudflare building any branch other than "main" (CF_PAGES=1 and CF_PAGES_BRANCH is not "main"),
//             or --preview. Every flag is on.
//   main      everything else, including a plain local build. Every flag is off unless --launch or EI_LAUNCH=1.
//
// When in doubt the answer is "main" with the flags off, so a build nobody labelled ships nothing new.
// The restyle and the postings feed are not behind a flag.

/** @returns {{ mode: 'main'|'preview', flags: { pass: boolean, questions: boolean, signup: boolean } }} */
export function resolveBuild(env = {}, argv = []) {
  const preview = argv.includes('--preview') || (env.CF_PAGES === '1' && (env.CF_PAGES_BRANCH || '') !== 'main');
  const on = preview || argv.includes('--launch') || env.EI_LAUNCH === '1';
  return { mode: preview ? 'preview' : 'main', flags: { pass: on, questions: on, signup: on } };
}

/**
 * Why this build must not ship as it is: one line per problem, each naming the fix. Empty when it may ship.
 * Only a main build can fail here. A preview may show drafts, the pending address and sample sets.
 * A missing contract value counts as "not ready", so the safe answer is the default.
 * @param {{ mode: string, flags: Record<string, boolean> }} build from resolveBuild
 * @param {object} contract shared/contract.json
 * @param {{ id: string, sample?: boolean }[]} shownSets the question sets this build would show
 * @returns {string[]}
 */
export function releaseProblems({ mode, flags }, contract, shownSets = []) {
  if (mode !== 'main') return [];
  const problems = [];
  if (flags.signup && contract.address?.pending !== false) {
    problems.push('postal address is pending: the street line is missing. Every signup form and email must show a full mailing address. '
      + 'Fix: put the full address, street line included, in address.postal in shared/contract.json and set address.pending to false.');
  }
  if (Object.values(flags).some(Boolean) && contract.legal?.draft !== false) {
    problems.push('the privacy and terms pages are still drafts. '
      + 'Fix: have the owner and a lawyer review them, then set legal.draft to false in shared/contract.json.');
  }
  const samples = shownSets.filter((set) => set.sample === true).map((set) => set.id);
  if (samples.length) {
    problems.push(`sample question sets in a main build: ${samples.join(', ')}. Sample sets are for preview builds only. `
      + 'Fix: pick the sets with setsForBuild(sets, mode) in scripts/questions.mjs, which leaves sample sets out of a main build.');
  }
  return problems;
}

/**
 * Whether the App Store listing is public. Off by default, in every mode, including a preview: the store button,
 * the Smart App Banner and the schema installUrl appear only when the owner builds with APP_STORE_LIVE=1
 * (or --app-store-live), after the app is released. Kept apart from the launch flags on purpose: it is not a
 * feature of the site, and turning it on must not turn the pass, the questions or the signup on.
 */
export const isAppStoreLive = (env = {}, argv = []) => env.APP_STORE_LIVE === '1' || argv.includes('--app-store-live');

/**
 * Whether the optional heatmap tool loads. Off by default in every mode, a preview included: on only with
 * --heatmap (or EI_HEATMAP=1) AND a non-empty POSTHOG_KEY, so a switch with no key never ships a broken tag.
 * Kept out of `flags` like isAppStoreLive: it is not a launch feature, and a launch must not turn it on.
 * @returns {boolean}
 */
export const isHeatmapOn = (env = {}, argv = []) => (env.EI_HEATMAP === '1' || argv.includes('--heatmap')) && Boolean((env.POSTHOG_KEY || '').trim());
