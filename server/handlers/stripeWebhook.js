// Stripe's webhook. The only place a web purchase turns the pass on or off.
import { HttpError, WEBHOOK_BODY_LIMIT, json, readText } from '../http.js';
import { GRANT, RECEIPT, REVOKE } from '../domain/entitlement.js';
import { stripeDecision, stripeSignatureOk } from '../domain/stripeEvents.js';

/**
 * POST /api/stripe/webhook. 200 for every verified event, so Stripe stops retrying.
 * One transaction: the receipt, and the grant or the revoke. A store error is a 500, so Stripe retries.
 */
export async function stripeWebhook(request, config, ports) {
  if (!config.stripeWebhookSecret) throw new HttpError(500, 'misconfigured');
  const raw = await readText(request, WEBHOOK_BODY_LIMIT);
  const now = ports.clock.now();
  const signed = await stripeSignatureOk(raw, request.headers.get('stripe-signature'), config.stripeWebhookSecret, now);
  if (!signed) throw new HttpError(400, 'invalid_signature');

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'bad_request');
  }
  if (typeof event?.id !== 'string' || typeof event.type !== 'string') throw new HttpError(400, 'bad_request');

  const decision = stripeDecision(event);
  const statements = [{ sql: RECEIPT, params: ['stripe', event.id, event.type, decision.externalId, decision.kind, now] }];
  if (decision.kind === 'grant') statements.push({ sql: GRANT, params: ['stripe', decision.externalId, decision.accountId, now] });
  if (decision.kind === 'revoke') statements.push({ sql: REVOKE, params: ['stripe', decision.externalId, decision.reason, now] });
  await ports.store.batch(statements);
  return json(200, { received: true });
}
