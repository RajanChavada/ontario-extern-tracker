// Stripe over fetch. One call: create a Checkout Session for a one-time payment.
// Tests point `baseUrl` at a local fake. Nothing here knows about entitlements.

const SAFE_TOKEN = /^[a-zA-Z0-9_.\[\]]{1,80}$/;

/** Keep only Stripe type/param tokens that are safe to log. The error message can echo an email. */
function safeToken(value) {
  return typeof value === 'string' && SAFE_TOKEN.test(value) ? value : undefined;
}

/**
 * @param {{ secretKey: string, baseUrl?: string, fetch: typeof fetch }} options
 * @returns {import('../types.js').StripePort}
 */
export function createStripe({ secretKey, baseUrl = 'https://api.stripe.com', fetch }) {
  return {
    async createCheckoutSession(params, idempotencyKey) {
      const form = new URLSearchParams({
        mode: 'payment',
        'line_items[0][price]': params.priceId,
        'line_items[0][quantity]': '1',
        client_reference_id: params.clientReferenceId,
        customer_email: params.customerEmail,
        'metadata[app]': params.metadataApp,
        // Card only, so a completed session always means the money arrived.
        // Stripe API 2026-11-18.endive no longer accepts payment_method_types on Checkout Sessions.
        'allowed_payment_method_types[0]': 'card',
        success_url: params.successUrl,
        cancel_url: params.cancelUrl,
      });
      const response = await fetch(`${baseUrl}/v1/checkout/sessions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Idempotency-Key': idempotencyKey,
        },
        body: form.toString(),
      });
      // Parse failures too: logs need the error type, but the body can echo the email and is never passed on.
      let body = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }
      const session = response.ok ? body : null;
      if (typeof session?.id === 'string' && typeof session.url === 'string') {
        return { id: session.id, url: session.url };
      }
      const err = new Error('stripe_checkout_failed');
      err.stripeErrorType = safeToken(body?.error?.type);
      err.stripeErrorParam = safeToken(body?.error?.param);
      err.stripeHttpStatus = response.status;
      throw err;
    },
  };
}
