// Stripe over fetch. One call: create a Checkout Session for a one-time payment.
// Tests point `baseUrl` at a local fake. Nothing here knows about entitlements.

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
        'payment_method_types[0]': 'card',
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
      const session = response.ok ? await response.json() : null;
      // Stripe's error body can echo the email, so it is never passed on.
      if (typeof session?.id !== 'string' || typeof session.url !== 'string') throw new Error('stripe_checkout_failed');
      return { id: session.id, url: session.url };
    },
  };
}
