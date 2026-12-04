// Starts a Stripe Checkout for the signed-in account. Writes no entitlement: only the webhook does.
import { HttpError, json, readJson } from '../http.js';
import { SELECT_BY_ACCOUNT, SELECT_CHECKOUT, UPSERT_CHECKOUT, hasPass, toEntitlement } from '../domain/entitlement.js';
import { limit, requireAccount } from '../steps.js';

// Stripe Checkout sessions last 24 hours, and Stripe remembers an idempotency key for the same period.
export const CHECKOUT_TTL_SECONDS = 24 * 60 * 60;

/** POST /api/checkout. 200 { url } to send the browser to. */
export async function createCheckout(request, config, ports) {
  await readJson(request);
  const account = await requireAccount(request, config, ports);
  await limit(config, ports, 'checkout', account.id, 10, 3600);
  const rows = (await ports.store.all(SELECT_BY_ACCOUNT, account.id)).map(toEntitlement);
  if (hasPass(rows)) throw new HttpError(409, 'already_active');
  if (!config.stripeSecretKey) throw new HttpError(500, 'misconfigured');

  const now = ports.clock.now();
  const pending = await ports.store.first(SELECT_CHECKOUT, account.id);
  if (pending && pending.expires_at > now) return json(200, { url: pending.url });

  // Same account in the same 24 hours gets the same Stripe session, so a late webhook cannot open a second one.
  // v2: the Checkout Session body changed (allowed_payment_method_types). Reusing the old key would replay Stripe's cached 400.
  const window = Math.floor(now / CHECKOUT_TTL_SECONDS);
  let session;
  try {
    session = await ports.stripe.createCheckoutSession({
      priceId: config.stripePriceId,
      clientReferenceId: account.id,
      customerEmail: account.email,
      metadataApp: config.stripeMetadataApp,
      successUrl: `${config.siteUrl}/pass/active`,
      cancelUrl: `${config.siteUrl}/pass`,
    }, `ei-checkout-v2-${account.id}-${window}`);
  } catch (err) {
    const type = err?.stripeErrorType ?? 'unknown';
    const param = err?.stripeErrorParam;
    const status = err?.stripeHttpStatus;
    console.error(`checkout_unavailable ${type}${param ? ` ${param}` : ''}${status != null ? ` ${status}` : ''}`);
    throw new HttpError(502, 'checkout_unavailable');
  }
  await ports.store.batch([
    { sql: UPSERT_CHECKOUT, params: [account.id, session.id, session.url, now, now + CHECKOUT_TTL_SECONDS] },
  ]);
  return json(200, { url: session.url });
}
