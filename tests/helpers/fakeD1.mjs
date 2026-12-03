// A stand-in for a Cloudflare D1 binding over node:sqlite: the same calls d1Store makes
// (prepare, bind, first, all, batch) and the same result shapes. Tests only.

import { plainParams } from '../../server/ports/plainParams.js';

/** @param {import('node:sqlite').DatabaseSync} db */
export function fakeD1(db) {
  const rows = (sql, params) => {
    const plain = plainParams(sql, params);
    return db.prepare(plain.sql).all(...plain.params).map((row) => ({ ...row }));
  };
  const statement = (sql, params = []) => ({
    sql,
    params,
    bind: (...values) => statement(sql, values),
    first: async () => rows(sql, params)[0] ?? null,
    all: async () => ({ success: true, meta: {}, results: rows(sql, params) }),
  });
  return {
    prepare: (sql) => statement(sql),
    // D1 runs a batch as one transaction: if a statement fails, none of them is kept.
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const results = statements.map((s) => ({ success: true, meta: {}, results: rows(s.sql, s.params) }));
        db.exec('COMMIT');
        return results;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
  };
}
