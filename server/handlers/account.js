// The pass as the caller sees it, and account deletion.
import { json, readJson, sessionCookie } from '../http.js';
import { isoTime } from '../domain/consent.js';
import { DETACH } from '../domain/entitlement.js';
import { requireAccount, resolveAccess } from '../steps.js';
import { unsubscribeStatements } from './signup.js';

/**
 * GET /api/entitlement. Never a 401: a bad or expired session reads as signed out and the client drops it.
 * `refunded` is true when a refund is on record for the account or the presented Apple purchase and nothing else is live.
 */
export async function getEntitlement(request, config, ports) {
  const access = await resolveAccess(request, config, ports);
  return json(200, {
    signedIn: access.account != null,
    ...(access.account && { email: access.account.email }),
    hasPass: access.holder,
    refunded: access.refunded,
  });
}

/**
 * POST /api/account/delete. One transaction: Apple purchases lose their owner, then the sessions, the
 * sign-in code and the account row go, and the address comes off the email list.
 * Purchase rows stay (ids and times only), so a later refund still lands.
 */
export async function deleteAccount(request, config, ports) {
  await readJson(request);
  const account = await requireAccount(request, config, ports);
  await ports.store.batch([
    { sql: DETACH, params: [account.id] },
    { sql: 'DELETE FROM sessions WHERE account_id = ?1', params: [account.id] },
    { sql: 'DELETE FROM login_codes WHERE email_key = ?1', params: [account.id] },
    { sql: 'DELETE FROM accounts WHERE id = ?1', params: [account.id] },
    ...unsubscribeStatements('email', account.email, isoTime(ports.clock.now())),
  ]);
  return json(200, { deleted: true }, { 'Set-Cookie': sessionCookie('', 0) });
}
