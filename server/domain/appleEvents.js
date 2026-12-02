// Pure Apple rules: is this transaction our pass, which row is it, and what does a notification mean.

/** The entitlements.external_id of an Apple purchase. Sandbox ids get a prefix so they never collide with real ones. */
export function appleExternalId(tx) {
  return tx.environment === 'Sandbox' ? 'sandbox:' + tx.originalTransactionId : tx.originalTransactionId;
}

/**
 * Why a signed transaction cannot stand for the pass, or null when it can.
 * @param {import('../types.js').AppleTx} tx
 * @param {{ appleBundleId: string, appleProductId: string }} config
 * @returns {'wrong_bundle'|'wrong_product'|'unknown_environment'|'no_transaction_id'|null}
 */
export function appleProblem(tx, config) {
  if (tx.bundleId !== config.appleBundleId) return 'wrong_bundle';
  if (tx.productId !== config.appleProductId) return 'wrong_product';
  if (tx.environment !== 'Production' && tx.environment !== 'Sandbox') return 'unknown_environment';
  if (typeof tx.originalTransactionId !== 'string' || tx.originalTransactionId === '') return 'no_transaction_id';
  return null;
}

/**
 * What a verified notification does to the pass. REFUND and REVOKE end it. Everything else is only recorded.
 * REFUND_REVERSED is ignored on purpose: revoked_at is written once (decision D-021).
 * @param {import('../types.js').AppleNote} note
 * @returns {{ kind: 'revoke', externalId: string, reason: 'refund'|'revoke', at: number } | { kind: 'ignore', externalId: string|null }}
 */
export function appleDecision(note, config) {
  const tx = note.transaction;
  const ours = tx != null && appleProblem(tx, config) === null;
  const externalId = ours ? appleExternalId(tx) : null;
  const reason = { REFUND: 'refund', REVOKE: 'revoke' }[note.notificationType];
  const ms = tx?.revocationDate ?? note.signedDate;
  if (!ours || !reason || typeof ms !== 'number') return { kind: 'ignore', externalId };
  return { kind: 'revoke', externalId, reason, at: Math.floor(ms / 1000) };
}
