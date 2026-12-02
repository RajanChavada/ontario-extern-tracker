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
