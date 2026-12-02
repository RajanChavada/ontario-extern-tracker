// Usage:
//   node scripts/generate-questions.mjs <sources.json> [--out <draft.json>]
//
// A skeleton. It turns a list of pages someone already read into a DRAFT question set: the source records are
// filled in and the question list is empty. A person writes the questions (content/questions/README.md).
// It never goes online, never writes a question and never publishes. With no --out it prints the draft and
// writes no file, so nothing lands in content/questions/ unless the caller names that path.
//
// <sources.json>:
//   { "id": "set-id", "scope": "hospital" | "posting", "hospitalId": "...", "postingId": "...", "title": "...",
//     "sources": [ { "id": "...", "url": "https://...", "title": "...", "fetched_on": "YYYY-MM-DD", "label": "..." } ] }
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { ontarioToday } from '../assets/logic.js';
import { validateQuestionSet } from './questions.mjs';

const WARNING = 'DRAFT. Made by scripts/generate-questions.mjs from a list of public pages. It has no questions yet. '
  + 'A person must write every prompt, pick the free ones and check each one against its source before the status changes.';

/** A draft set from the input: source records in, no questions. Its status is "draft", so no build shows it. */
export function draftSet(input, today) {
  return {
    draft: true,
    warning: WARNING,
    id: input.id,
    scope: input.scope,
    hospitalId: input.hospitalId,
    ...(input.postingId !== undefined && { postingId: input.postingId }),
    title: input.title,
    generatedOn: today,
    status: 'draft',
    // Only the fields of a source record are kept. Page text in the input stays out of the set.
    sources: (input.sources || []).map((s) => ({ id: s.id, url: s.url, title: s.title, fetched_on: s.fetched_on, label: s.label })),
    questions: [],
  };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const args = process.argv.slice(2);
  const outAt = args.indexOf('--out');
  const out = outAt >= 0 ? args[outAt + 1] : null;
  const inputPath = args.find((a, i) => !a.startsWith('--') && (outAt < 0 || i !== outAt + 1));
  if (!inputPath || (outAt >= 0 && !out)) {
    console.error('Usage: node scripts/generate-questions.mjs <sources.json> [--out <draft.json>]');
    process.exit(1);
  }
  let input;
  try { input = JSON.parse(readFileSync(inputPath, 'utf8')); } catch (e) { console.error(`FAILED: cannot read ${inputPath} (${e.message})`); process.exit(1); }
  const draft = draftSet(input, ontarioToday());
  const text = JSON.stringify(draft, null, 2) + '\n';
  if (out) {
    mkdirSync(dirname(resolve(out)), { recursive: true });
    writeFileSync(out, text);
    console.error(`wrote a draft to ${out}`);
  } else {
    process.stdout.write(text);
  }
  const problems = validateQuestionSet(draft);
  console.error(`WARNING: ${WARNING}`);
  console.error('WARNING: this is a draft. No build shows it, and nothing was published or sent anywhere.');
  if (problems.length) console.error(`Still to fix before it can be used:\n  ${problems.join('\n  ')}`);
}
