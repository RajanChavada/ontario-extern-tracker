// The one place the server reads its environment. Runs first on every request.
import { contract } from './contract.js';
import { HttpError } from './http.js';

const text = (v) => (typeof v === 'string' ? v.trim() : '');

/**
 * @param {Record<string, unknown>} env
 * @returns {import('./types.js').Config}
 * @throws {HttpError} 500 `misconfigured`, or 404 when production is not launched
 */
export function readEnv(env) {
  const named = text(env.EI_ENV);
  const environment = named === 'production' || named === 'preview'
    ? named
    : env.CF_PAGES_BRANCH === 'main' ? 'production' : 'preview';
  const production = environment === 'production';

  // Live-key guard: a real Stripe key outside production means a preview could charge a real card.
  const stripeSecretKey = text(env.STRIPE_SECRET_KEY);
  if (!production && /^(sk|rk)_live_/.test(stripeSecretKey)) throw new HttpError(500, 'misconfigured');

  // Launch flag: production serves nothing until the owner turns it on.
  if (production && env.EI_LAUNCH !== '1') throw new HttpError(404, 'not_found');

  const authSecret = text(env.AUTH_SECRET);
  const stripePriceId = text(env.STRIPE_PRICE_ID) || (production ? '' : contract.pass.stripeTestPriceId);
  let siteUrl = '';
  try {
    siteUrl = new URL(text(env.SITE_URL)).origin;
  } catch {
    // left empty, refused below
  }
  if (authSecret.length < 32 || !siteUrl || siteUrl === 'null' || !stripePriceId) throw new HttpError(500, 'misconfigured');

  return {
    environment,
    siteUrl,
    authSecret,
    stripeSecretKey,
    stripeWebhookSecret: text(env.STRIPE_WEBHOOK_SECRET),
    stripePriceId,
    stripeMetadataApp: contract.pass.stripeMetadataApp,
    appleBundleId: contract.apple.bundleId,
    appleProductId: contract.pass.appleProductId,
  };
}
