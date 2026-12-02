// The pass rule and the only three statements that write the entitlements table.
// Design: docs/product/build-log/03-architecture.md section 7.2.

// hasPass has one owner: assets/rules.js, which the browser and the iOS fixtures share.
export { hasPass } from '../../assets/rules.js';

/**
 * True when the phone's own purchase unlocks: Apple has not revoked it and no refund is on record.
 * @param {import('../types.js').AppleTx} tx  a verified transaction
 * @param {import('../types.js').Entitlement|null} row  the row for that purchase, if any
 */
export const deviceHolds = (tx, row) => tx.revocationDate == null && row?.revokedAt == null;

/** GRANT(source, external_id, account_id, at): first owner wins, first time wins, revoked_at is not touched. */
export const GRANT = `INSERT INTO entitlements (source, external_id, account_id, granted_at) VALUES (?1, ?2, ?3, ?4)
ON CONFLICT (source, external_id) DO UPDATE SET
  account_id = COALESCE(entitlements.account_id, excluded.account_id),
  granted_at = COALESCE(entitlements.granted_at, excluded.granted_at)`;

/** REVOKE(source, external_id, reason, at): needs no account and no existing row. */
export const REVOKE = `INSERT INTO entitlements (source, external_id, revoke_reason, revoked_at) VALUES (?1, ?2, ?3, ?4)
ON CONFLICT (source, external_id) DO UPDATE SET
  revoked_at    = COALESCE(entitlements.revoked_at, excluded.revoked_at),
  revoke_reason = COALESCE(entitlements.revoke_reason, excluded.revoke_reason)`;

/** DETACH(account_id): deleteAccount only. Stripe rows keep their owner id, so the same email gets the pass back. */
export const DETACH = `UPDATE entitlements SET account_id = NULL WHERE account_id = ?1 AND source = 'apple'`;

/** RECEIPT(source, event_id, type, external_id, outcome, at): one row per provider event. A replay adds nothing. */
export const RECEIPT = `INSERT OR IGNORE INTO provider_events (source, event_id, type, external_id, outcome, received_at)
VALUES (?1, ?2, ?3, ?4, ?5, ?6)`;

export const SELECT_BY_ACCOUNT =`SELECT source, external_id, account_id, granted_at, revoked_at, revoke_reason
FROM entitlements WHERE account_id = ?1`;

export const SELECT_BY_PURCHASE = `SELECT source, external_id, account_id, granted_at, revoked_at, revoke_reason
FROM entitlements WHERE source = ?1 AND external_id = ?2`;

/** A table row as the Entitlement the rules read. @returns {import('../types.js').Entitlement} */
export const toEntitlement = (row) => ({
  source: row.source,
  externalId: row.external_id,
  accountId: row.account_id,
  grantedAt: row.granted_at,
  revokedAt: row.revoked_at,
  revokeReason: row.revoke_reason,
});
