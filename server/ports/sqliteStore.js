// Store over node:sqlite in memory, with the real migrations applied. Tests and the dev server only.
// functions/ must never import this file: Cloudflare has no node:sqlite.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { plainParams } from './plainParams.js';

const MIGRATIONS = new URL('../migrations/', import.meta.url);

/** A fresh in-memory database with every table from the migrations, in name order. */
export function openDatabase() {
  const db = new DatabaseSync(':memory:');
  const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql')).sort();
  for (const name of files) db.exec(readFileSync(new URL(name, MIGRATIONS), 'utf8'));
  return db;
}

/**
 * @param {DatabaseSync} [db]
 * @returns {import('../types.js').Store & { db: DatabaseSync }}
 */
export function sqliteStore(db = openDatabase()) {
  // node:sqlite returns rows with no prototype. Copy them so they compare equal to plain objects.
  const run = (sql, params) => {
    const plain = plainParams(sql, params);
    return db.prepare(plain.sql).all(...plain.params).map((row) => ({ ...row }));
  };
  return {
    db,
    async first(sql, ...params) {
      return run(sql, params)[0] ?? null;
    },
    async all(sql, ...params) {
      return run(sql, params);
    },
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const results = statements.map((s) => run(s.sql, s.params ?? []));
        db.exec('COMMIT');
        return results;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
  };
}
