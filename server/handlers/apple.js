// Apple purchases: link one to the signed-in email, and take refunds from App Store Server Notifications.
import { HttpError, WEBHOOK_BODY_LIMIT, json, readJson } from '../http.js';
import { appleDecision, appleExternalId, appleProblem } from '../domain/appleEvents.js';
import { GRANT, RECEIPT, REVOKE, SELECT_BY_PURCHASE, toEntitlement } from '../domain/entitlement.js';
import { APPLE_HEADER, limit, requireAccount } from '../steps.js';

/**
 * POST /api/apple/link { signedTransaction } (or the transaction in the X-EI-Apple-Transaction header).
 * One transaction: grant to this account, record Apple's own refund if the transaction carries one, read the row.
 * The first owner keeps the purchase. Anyone else gets 409.
 */
export async function linkApplePurchase(request, config, ports) {
  const body = await readJson(request);
  const account = await requireAccount(request, config, ports);
  await limit(config, ports, 'apple-link', account.id, 10, 3600);
  const jws = typeof body.signedTransaction === 'string' ? body.signedTransaction : request.headers.get(APPLE_HEADER);
  const tx = jws ? await ports.apple.verifyTransaction(jws) : null;
  if (!tx || appleProblem(tx, config) !== null) throw new HttpError(400, 'invalid_transaction');

  const externalId = appleExternalId(tx);
  const statements = [{ sql: GRANT, params: ['apple', externalId, account.id, ports.clock.now()] }];
  if (tx.revocationDate != null) {
    statements.push({ sql: REVOKE, params: ['apple', externalId, 'refund', Math.floor(tx.revocationDate / 1000)] });
  }
  statements.push({ sql: SELECT_BY_PURCHASE, params: ['apple', externalId] });
  const results = await ports.store.batch(statements);
  const row = toEntitlement(results.at(-1)[0]);
  if (row.accountId !== account.id) throw new HttpError(409, 'already_linked');
  return json(200, { active: row.revokedAt == null });
}

/**
 * POST /api/apple/notifications { signedPayload }. 200 for every verified notification.
 * One transaction: the receipt by notificationUUID, and a revoke for REFUND and REVOKE.
 * The revoke needs no account and no existing row, so a refund for a purchase nobody linked is not lost.
 */
export async function appStoreNotification(request, config, ports) {
  const body = await readJson(request, WEBHOOK_BODY_LIMIT);
  const note = typeof body.signedPayload === 'string' ? await ports.apple.verifyNotification(body.signedPayload) : null;
  if (!note) throw new HttpError(400, 'invalid_payload');

  const decision = appleDecision(note, config);
  const statements = [{
    sql: RECEIPT,
    params: ['apple', note.notificationUUID, note.notificationType, decision.externalId, decision.kind, ports.clock.now()],
  }];
  if (decision.kind === 'revoke') {
    statements.push({ sql: REVOKE, params: ['apple', decision.externalId, decision.reason, decision.at] });
  }
  await ports.store.batch(statements);
  return json(200, { received: true });
}
