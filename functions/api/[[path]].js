// Cloudflare Pages Functions adapter for every /api/* request: builds the ports from `env` and calls the router.
// Only web-standard APIs here. Never import sqliteStore.js or a Node built-in: Cloudflare has neither.
import { handleRequest } from '../../server/router.js';
import { APPLE_ROOT_CA_G3 } from '../../server/ports/appleRoot.js';
import { createAppleVerifier } from '../../server/ports/appleVerifier.js';
import { d1Store } from '../../server/ports/d1Store.js';
import { createMailer } from '../../server/ports/mailer.js';
import { createStripe } from '../../server/ports/stripe.js';
import { systemClock, systemRandom } from '../../server/ports/system.js';

/**
 * @param {Record<string, any>} env  the Pages bindings: the D1 database `DB` and the variables in .dev.vars.example.
 *   With RESEND_API_KEY set, mail goes through Resend. Without it, a route that sends mail answers 503 email_not_sent.
 */
export function buildPorts(env) {
  return {
    store: d1Store(env.DB),
    mailer: createMailer(env, { fetch: (input, init) => fetch(input, init) }),
    clock: systemClock,
    random: systemRandom,
    stripe: createStripe({
      secretKey: typeof env.STRIPE_SECRET_KEY === 'string' ? env.STRIPE_SECRET_KEY.trim() : '',
      fetch: (input, init) => fetch(input, init),
    }),
    apple: createAppleVerifier({ root: APPLE_ROOT_CA_G3, clock: systemClock }),
  };
}

export const onRequest = ({ request, env }) => handleRequest(request, env, buildPorts(env));
