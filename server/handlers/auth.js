// Sign-in with a 6-digit emailed code. No passwords. Accounts are created on the first successful verify.
import { contract } from '../contract.js';
import { HttpError, json, readJson, sessionCookie, sessionToken } from '../http.js';
import {
  base64Url, codeFromBytes, codeHash, emailKey, fromHex, normalizeEmail, timingSafeEqual, toHex, tokenHash,
} from '../domain/auth.js';
import { SELECT_BY_ACCOUNT, hasPass, toEntitlement } from '../domain/entitlement.js';
import { clientIp, limit, sendMail } from '../steps.js';

const CODE_TTL_SECONDS = contract.auth.codeTtlSeconds;
const MAX_ATTEMPTS = contract.auth.maxAttempts;
const SESSION_SECONDS = contract.auth.sessionDays * 86400;
// Compared against when there is no live code, so a missing code costs the same work as a wrong one.
const NO_CODE = new Uint8Array(32);

function drawCode(random) {
  for (;;) {
    const code = codeFromBytes(random.bytes(4));
    if (code !== null) return code;
  }
}

/** POST /api/auth/request-code { email }. Same work and same reply for a new and a known email. */
export async function requestCode(request, config, ports) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  if (!email) throw new HttpError(400, 'bad_request');
  await limit(config, ports, 'code-ip', clientIp(request), 10, 900);
  await limit(config, ports, 'code-email', email, 3, 900);
  await limit(config, ports, 'code-email-day', email, 10, 86400);

  const key = await emailKey(email, config.authSecret);
  const code = drawCode(ports.random);
  await ports.store.batch([{
    sql: `INSERT INTO login_codes (email_key, code_hash, expires_at, attempts) VALUES (?1, ?2, ?3, 0)
          ON CONFLICT (email_key) DO UPDATE SET
            code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0`,
    params: [key, toHex(await codeHash(key, code, config.authSecret)), ports.clock.now() + CODE_TTL_SECONDS],
  }]);
  await sendMail(ports, { to: email, template: 'sign-in-code', data: { code } });
  return json(200, { ok: true });
}

/** POST /api/auth/verify-code { email, code, client }. Wrong, expired, used and locked codes all get the same 400. */
export async function verifyCode(request, config, ports) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const client = body.client;
  if (!email || (client !== 'web' && client !== 'ios')) throw new HttpError(400, 'bad_request');
  await limit(config, ports, 'verify-ip', clientIp(request), 30, 900);

  const now = ports.clock.now();
  const key = await emailKey(email, config.authSecret);
  // Count the try before checking it, in one statement, so parallel guesses share the five tries.
  const live = await ports.store.first(
    `UPDATE login_codes SET attempts = attempts + 1
     WHERE email_key = ?1 AND attempts < ?2 AND expires_at > ?3 RETURNING code_hash`,
    key, MAX_ATTEMPTS, now,
  );
  const offered = await codeHash(key, typeof body.code === 'string' ? body.code.trim() : '', config.authSecret);
  const matches = timingSafeEqual(offered, live ? fromHex(live.code_hash) : NO_CODE);
  if (!live || !matches) throw new HttpError(400, 'invalid_code');

  // One transaction. The account and the session are written only while the code is still there,
  // and the same transaction deletes the code, so a code makes one session.
  const token = base64Url(ports.random.bytes(32));
  const codeStillThere = 'SELECT 1 FROM login_codes WHERE email_key = ?1 AND code_hash = ?2';
  const results = await ports.store.batch([
    {
      sql: `INSERT INTO accounts (id, email, created_at) SELECT ?1, ?3, ?4 WHERE EXISTS (${codeStillThere})
            ON CONFLICT DO NOTHING`,
      params: [key, live.code_hash, email, now],
    },
    {
      sql: `INSERT INTO sessions (token_hash, account_id, client, expires_at) SELECT ?3, ?1, ?4, ?5
            WHERE EXISTS (${codeStillThere})`,
      params: [key, live.code_hash, await tokenHash(token), client, now + SESSION_SECONDS],
    },
    { sql: 'DELETE FROM login_codes WHERE email_key = ?1 AND code_hash = ?2 RETURNING email_key', params: [key, live.code_hash] },
    { sql: SELECT_BY_ACCOUNT, params: [key] },
  ]);
  if (results[2].length === 0) throw new HttpError(400, 'invalid_code');

  const reply = { email, hasPass: hasPass(results[3].map(toEntitlement)) };
  // The website gets a cookie its scripts cannot read. The app gets the token once and keeps it in the Keychain.
  return client === 'web'
    ? json(200, reply, { 'Set-Cookie': sessionCookie(token, SESSION_SECONDS) })
    : json(200, { ...reply, token });
}

/** POST /api/auth/sign-out. Ends this session and clears the cookie. Safe to call when already signed out. */
export async function signOut(request, config, ports) {
  await readJson(request);
  const token = sessionToken(request);
  if (token) {
    await ports.store.batch([{ sql: 'DELETE FROM sessions WHERE token_hash = ?1', params: [await tokenHash(token)] }]);
  }
  return json(200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
}
