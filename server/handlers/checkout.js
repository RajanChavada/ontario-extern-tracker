// Starts a Stripe Checkout for the signed-in account. Writes no entitlement: only the webhook does.
import { HttpError, json, readJson } from '../http.js';
import { SELECT_BY_ACCOUNT, hasPass, toEntitlement } from '../domain/entitlement.js';
import { limit, requireAccount } from '../steps.js';

const IDEMPOTENCY_WINDOW_SECONDS = 600;

/** POST /api/checkout. 200 { url } to send the browser to. */
export async function createCheckout(request, config, ports) {
  await readJson(request);
  const account = await requireAccount(request, config, ports);
  await limit(config, ports, 'checkout', account.id, 10, 3600);
  const rows = (await ports.store.all(SELECT_BY_ACCOUNT, account.id)).map(toEntitlement);
  if (hasPass(rows)) throw new HttpError(409, 'already_active');
  if (!config.stripeSecretKey) throw new HttpError(500, 'misconfigured');

  // Same account in the same 10 minutes gets the same Stripe session, so a double tap cannot open two.
  const window = Math.floor(ports.clock.now() / IDEMPOTENCY_WINDOW_SECONDS);
  let session;
  try {
    session = await ports.stripe.createCheckoutSession({
      priceId: config.stripePriceId,
      clientReferenceId: account.id,
      customerEmail: account.email,
      metadataApp: config.stripeMetadataApp,
      successUrl: `${config.siteUrl}/pass/active`,
      cancelUrl: `${config.siteUrl}/pass`,
    }, `ei-checkout-${account.id}-${window}`);
  } catch {
    throw new HttpError(502, 'checkout_unavailable');
  }
  return json(200, { url: session.url });
}
