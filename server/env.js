// The one place the server reads its environment. Runs first on every request.
import { contract } from './contract.js';
import { ConfigError, HttpError } from './http.js';

const text = (v) => (typeof v === 'string' ? v.trim() : '');

/** 'live', 'test', or 'other'. Never returns or logs the key itself. */
export function stripeKeyMode(key) {
  if (/^(sk|rk)_live_/.test(key)) return 'live';
  if (/^(sk|rk)_test_/.test(key)) return 'test';
  return 'other';
}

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

  // Live and test Stripe keys must stay in their own environment. The error names the setting, never the key.
  const stripeSecretKey = text(env.STRIPE_SECRET_KEY);
  if (stripeSecretKey) {
    const mode = stripeKeyMode(stripeSecretKey);
    if (mode === 'live' && !production) {
      throw new ConfigError('STRIPE_SECRET_KEY is a live key, but this environment is not production');
    }
    if (mode === 'test' && production) {
      throw new ConfigError('STRIPE_SECRET_KEY is a test key, but this environment is production');
    }
    if (mode === 'other' && production) {
      throw new ConfigError('STRIPE_SECRET_KEY in production must be a live key');
    }
  }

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
    // Off unless exactly "1". docs/EMAIL-SETUP.md, "Daily alerts" and "Follow a hospital".
    roundupDaily: env.ROUNDUP_DAILY === '1',
    followHospital: env.FOLLOW_HOSPITAL === '1',
  };
}

/**
 * The mail settings, read by createMailer (server/ports/mailer.js) and never by a handler. Nothing here is logged.
 * @param {Record<string, unknown>} env
 */
export function readMailEnv(env) {
  const provider = text(env.MAIL_PROVIDER).toLowerCase() || 'resend';
  return {
    provider,
    // Another provider reads its own key here.
    apiKey: provider === 'resend' ? text(env.RESEND_API_KEY) : '',
    from: text(env.MAIL_FROM) || 'Extern Insider <alerts@ontarioexterns.ca>',
    replyTo: text(env.MAIL_REPLY_TO) || contract.brand.contactEmail,
    mailingAddress: text(env.MAILING_ADDRESS),
  };
}
