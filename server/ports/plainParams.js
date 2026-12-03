// Tests and the dev server only: no Node built-in here, so any test helper can import it.
/**
 * D1 takes numbered parameters (?1, ?2, and ?1 again). node:sqlite before 22.17 binds them wrongly ("column index out of range"),
 * and Cloudflare builds on Node 22.16. So turn each ?N into a plain ? and repeat the value where the number repeats.
 * @param {string} sql
 * @param {unknown[]} params
 * @returns {{ sql: string, params: unknown[] }}
 */
export function plainParams(sql, params) {
  if (!/\?\d/.test(sql)) return { sql, params };
  const bound = [];
  const plain = sql.replace(/\?(\d+)/g, (_, n) => {
    if (Number(n) < 1 || Number(n) > params.length) throw new Error(`plainParams: ?${n} has no parameter`);
    bound.push(params[Number(n) - 1]);
    return '?';
  });
  return { sql: plain, params: bound };
}
