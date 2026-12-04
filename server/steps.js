// Steps several handlers share. One implementation each: who is signed in, who holds the pass, rate limits.
import { HttpError, sessionToken } from './http.js';
import { ipBucket, rateKey, tokenHash } from './domain/auth.js';
import { appleExternalId, appleProblem } from './domain/appleEvents.js';
import { SELECT_BY_ACCOUNT, SELECT_BY_PURCHASE, deviceHolds, hasPass, toEntitlement } from './domain/entitlement.js';
import { MailerError } from './ports/mailer.js';

/** The header the app uses to send Apple's signed transaction as proof of purchase. */
export const APPLE_HEADER = 'X-EI-Apple-Transaction';

const LONGEST_WINDOW = 86400;

/**
 * The signed-in account, or null. The token comes from `Authorization: Bearer`, else the session cookie.
 * @returns {Promise<import('./types.js').Account|null>}
 */
export async function authenticate(request, config, ports) {
  const token = sessionToken(request);
  if (!token) return null;
  const hash = await tokenHash(token);
  const row = await ports.store.first(
    `SELECT a.id, a.email FROM sessions s JOIN accounts a ON a.id = s.account_id
     WHERE s.token_hash = ?1 AND s.expires_at > ?2`,
    hash, ports.clock.now(),
  );
  return row ? { id: row.id, email: row.email, tokenHash: hash } : null;
}

/** The signed-in account, or a 401. */
export async function requireAccount(request, config, ports) {
  const account = await authenticate(request, config, ports);
  if (!account) throw new HttpError(401, 'unauthorized');
  return account;
}

/**
 * Who is asking and whether they hold the pass. Reads only, writes nothing.
 * The pass is held when the account has a live purchase, or when the request carries a verified Apple
 * transaction that neither Apple nor our table says was refunded.
 * @returns {Promise<{ account: import('./types.js').Account|null, holder: boolean, refunded: boolean, deviceOnly: boolean, externalId: string|null }>}
 */
export async function resolveAccess(request, config, ports) {
  const account = await authenticate(request, config, ports);
  const rows = account ? (await ports.store.all(SELECT_BY_ACCOUNT, account.id)).map(toEntitlement) : [];

  let device = null;
  const jws = request.headers.get(APPLE_HEADER);
  const tx = jws ? await ports.apple.verifyTransaction(jws) : null;
  if (tx && appleProblem(tx, config) === null) {
    const externalId = appleExternalId(tx);
    const row = await ports.store.first(SELECT_BY_PURCHASE, 'apple', externalId);
    device = { externalId, holds: deviceHolds(tx, row ? toEntitlement(row) : null) };
  }

  const accountHolds = hasPass(rows);
  const holder = accountHolds || device?.holds === true;
  return {
    account,
    holder,
    // A refund is on record and nothing else is live. A presented purchase that does not hold was refunded.
    refunded: !holder && (rows.some((r) => r.revokedAt != null) || device != null),
    deviceOnly: !accountHolds && device?.holds === true,
    externalId: device?.externalId ?? null,
  };
}

/**
 * Sends one email. When it cannot go out, the reply is 503 `email_not_sent`, so no page says an email is on its way.
 * The log names the template and the reason code (for example mailer_not_configured), never the address or the data.
 */
export async function sendMail(ports, message) {
  try {
    await ports.mailer.send(message);
  } catch (err) {
    console.error(`mail not sent ${message.template} ${err instanceof MailerError ? err.message : err?.name ?? 'Error'}`);
    throw new HttpError(503, 'email_not_sent');
  }
}

/** The caller's IP as a rate-limit subject. Only ever used inside a keyed hash. */
export const clientIp = (request) => ipBucket(request.headers.get('cf-connecting-ip'));

/**
 * Counts one hit for `subject` in the current window and answers 429 once it passes `max`.
 * One upsert, so parallel requests share the count. Windows older than a day are dropped in the same write.
 */
export async function limit(config, ports, scope, subject, max, seconds) {
  const now = ports.clock.now();
  const windowStart = now - (now % seconds);
  const key = await rateKey(scope, subject, config.authSecret);
  const results = await ports.store.batch([
    { sql: 'DELETE FROM rate_limits WHERE window_start < ?1', params: [now - LONGEST_WINDOW] },
    {
      sql: `INSERT INTO rate_limits (key, window_start, hits) VALUES (?1, ?2, 1)
            ON CONFLICT (key, window_start) DO UPDATE SET hits = hits + 1 RETURNING hits`,
      params: [key, windowStart],
    },
  ]);
  if (results[1][0].hits > max) {
    throw new HttpError(429, 'rate_limited', { 'Retry-After': String(windowStart + seconds - now) });
  }
}
