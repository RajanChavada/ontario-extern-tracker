// Store over a Cloudflare D1 binding. D1 runs a batch as one transaction.

/**
 * @param {{ prepare(sql: string): any, batch(statements: any[]): Promise<any[]> }} db  the D1 binding
 * @returns {import('../types.js').Store}
 */
export function d1Store(db) {
  const prepare = (sql, params) => db.prepare(sql).bind(...params);
  return {
    async first(sql, ...params) {
      return (await prepare(sql, params).first()) ?? null;
    },
    async all(sql, ...params) {
      return (await prepare(sql, params).all()).results ?? [];
    },
    async batch(statements) {
      const results = await db.batch(statements.map((s) => prepare(s.sql, s.params ?? [])));
      return results.map((r) => r.results ?? []);
    },
  };
}
