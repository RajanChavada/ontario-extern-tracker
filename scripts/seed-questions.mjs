#!/usr/bin/env node
// Prints the SQL that loads the published question sets into the D1 table `question_sets`.
// It only prints. It opens no database and runs nothing. The owner runs the output later, for example:
//   node scripts/seed-questions.mjs > seed.sql
// and then applies seed.sql to the D1 database. Sample sets and drafts are never included.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isShowable } from '../assets/rules.js';

const quote = (text) => `'${String(text).replaceAll("'", "''")}'`;

/**
 * The seed as SQL text. After it runs, the table holds exactly the published sets, in order:
 * each one is added or updated, and a set that is no longer published is removed.
 * @param {object[]} sets  full sets, as loadQuestionSets() returns them
 */
export function seedSql(sets) {
  const published = sets.filter((set) => set.status === 'published' && set.sample !== true && isShowable(set.questions.length));
  const lines = [
    '-- Extern Insider: question sets for the D1 table question_sets.',
    `-- ${published.length} published set(s). Sample sets and drafts are left out. Safe to run again.`,
    published.length > 0
      ? `DELETE FROM question_sets WHERE id NOT IN (${published.map((set) => quote(set.id)).join(', ')});`
      : 'DELETE FROM question_sets;',
  ];
  published.forEach((set, position) => {
    lines.push(
      `INSERT INTO question_sets (id, position, full_json) VALUES (${quote(set.id)}, ${position}, ${quote(JSON.stringify(set))})`
      + ' ON CONFLICT (id) DO UPDATE SET position = excluded.position, full_json = excluded.full_json;',
    );
  });
  return lines.join('\n') + '\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { loadQuestionSets } = await import('./questions.mjs');
  process.stdout.write(seedSql(loadQuestionSets({ includeSamples: false })));
}
