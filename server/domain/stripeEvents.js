// Pure Stripe rules: is the webhook really from Stripe, and what does the event mean for the pass.
import { contract } from '../contract.js';
import { fromHex, keyedHash, timingSafeEqual } from './auth.js';

const TOLERANCE_SECONDS = 300;

/**
 * Checks a `Stripe-Signature` header: `t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<rawBody>">`.
 * A header may carry several v1 values while a secret is being rolled. One match is enough.
 */
export async function stripeSignatureOk(rawBody, header, secret, now) {
  if (typeof header !== 'string' || !secret) return false;
  let t = null;
  const candidates = [];
  for (const part of header.split(',')) {
    const eq = part.indexOf('=');
    const name = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (name === 't') t = value;
    if (name === 'v1' && /^[0-9a-f]{64}$/.test(value)) candidates.push(value);
  }
  if (!t || !/^\d+$/.test(t) || candidates.length === 0) return false;
  if (Math.abs(now - Number(t)) > TOLERANCE_SECONDS) return false;
  const expected = await keyedHash(secret, `${t}.${rawBody}`);
  let ok = false;
  for (const candidate of candidates) ok = timingSafeEqual(expected, fromHex(candidate)) || ok;
  return ok;
}

// Stripe sends an id, or the whole object when a field is expanded.
const refId = (ref) => (typeof ref === 'string' ? ref : typeof ref?.id === 'string' ? ref.id : null);

/**
 * What a verified Stripe event does to the pass.
 * `environment` keeps test and live events apart: production ignores livemode !== true,
 * and preview ignores livemode === true.
 * @param {'production'|'preview'} [environment]
 * @returns {{ kind: 'grant', externalId: string, accountId: string }
 *   | { kind: 'revoke', externalId: string, reason: 'refund'|'dispute' }
 *   | { kind: 'ignore', externalId: string|null }}
 */
export function stripeDecision(event, environment = 'preview') {
  const object = event?.data?.object ?? {};
  const externalId = refId(object.payment_intent);
  const ignore = { kind: 'ignore', externalId };
  if (!externalId) return ignore;
  const live = event.livemode === true;
  if (environment === 'production' ? !live : live) return ignore;

  if (event.type === 'checkout.session.completed') {
    const ours = object.mode === 'payment'
      && object.payment_status === 'paid'
      && object.metadata?.app === contract.pass.stripeMetadataApp
      && typeof object.client_reference_id === 'string'
      && /^[0-9a-f]{32}$/.test(object.client_reference_id);
    return ours ? { kind: 'grant', externalId, accountId: object.client_reference_id } : ignore;
  }
  // Only a full refund ends the pass. A partial refund is a discount.
  if (event.type === 'charge.refunded') {
    return object.refunded === true ? { kind: 'revoke', externalId, reason: 'refund' } : ignore;
  }
  // The money is taken back when the dispute opens.
  if (event.type === 'charge.dispute.created') return { kind: 'revoke', externalId, reason: 'dispute' };
  return ignore;
}
