// The one entry point: route table, environment check, origin rule, error replies and common headers.
// Design: docs/product/build-log/03-architecture.md section 8.
import { readEnv } from './env.js';
import { ConfigError, HttpError, json } from './http.js';
import { deleteAccount, getEntitlement } from './handlers/account.js';
import { appStoreNotification, linkApplePurchase } from './handlers/apple.js';
import { requestCode, signOut, verifyCode } from './handlers/auth.js';
import { createCheckout } from './handlers/checkout.js';
import { getQuestions } from './handlers/questions.js';
import { getGuide } from './handlers/guide.js';
import { confirmSignup, signup, unsubscribe } from './handlers/signup.js';
import { stripeWebhook } from './handlers/stripeWebhook.js';

/** Path, then method, then handler. @type {Record<string, Record<string, import('./types.js').Handler>>} */
export const ROUTES = {
  '/api/signup': { POST: signup },
  '/api/signup/confirm': { POST: confirmSignup },
  '/api/unsubscribe': { POST: unsubscribe },
  '/api/auth/request-code': { POST: requestCode },
  '/api/auth/verify-code': { POST: verifyCode },
  '/api/auth/sign-out': { POST: signOut },
  '/api/entitlement': { GET: getEntitlement },
  '/api/checkout': { POST: createCheckout },
  '/api/stripe/webhook': { POST: stripeWebhook },
  '/api/apple/link': { POST: linkApplePurchase },
  '/api/apple/notifications': { POST: appStoreNotification },
  '/api/questions': { GET: getQuestions },
  '/api/guide': { GET: getGuide },
  '/api/account/delete': { POST: deleteAccount },
};

// Pages `_headers` rules do not reach Functions replies, so every reply gets these here.
const COMMON_HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

const hasBearer = (request) => /^Bearer\s+\S+$/i.test(request.headers.get('authorization') ?? '');

async function dispatch(request, env, ports) {
  const config = readEnv(env);
  const { pathname } = new URL(request.url);
  if (!Object.hasOwn(ROUTES, pathname)) throw new HttpError(404, 'not_found');
  const methods = ROUTES[pathname];
  if (!Object.hasOwn(methods, request.method)) {
    throw new HttpError(405, 'method_not_allowed', { Allow: Object.keys(methods).join(', ') });
  }
  // A browser sends `Origin` on every POST, and its cookie rides along, so another website's POST is refused.
  // The app, Stripe and Apple send no `Origin`. A bearer token is not sent by a browser on its own, so it is exempt.
  const origin = request.headers.get('origin');
  if (request.method !== 'GET' && origin !== null && origin !== config.siteUrl && !hasBearer(request)) {
    throw new HttpError(403, 'forbidden_origin');
  }
  return methods[request.method](request, config, ports);
}

/**
 * Answers one request. Never throws: a known error becomes `{ error: code }`, anything else a bare 500.
 * @param {Request} request
 * @param {Record<string, unknown>} env  the raw environment, read by readEnv on every request
 * @param {import('./types.js').Ports} ports
 * @returns {Promise<Response>}
 */
export async function handleRequest(request, env, ports) {
  let response;
  try {
    response = await dispatch(request, env, ports);
  } catch (err) {
    if (err instanceof HttpError) {
      if (err instanceof ConfigError) console.error(`api misconfigured ${err.reason}`);
      response = json(err.status, { error: err.code }, err.headers);
    } else {
      // The path of a known route and the error's class name only. Never a message, a body, a code, a token or an email.
      console.error(`api 500 ${request.method} ${new URL(request.url).pathname} ${err?.name ?? 'Error'}`);
      response = json(500, { error: 'internal' });
    }
  }
  for (const [name, value] of Object.entries(COMMON_HEADERS)) response.headers.set(name, value);
  return response;
}
