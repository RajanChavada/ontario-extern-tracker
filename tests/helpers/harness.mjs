// What every server test starts from: a config, the ports, and `call()`, which goes through the real router.
// The store is node:sqlite in memory with the real migration. The Apple verifier is the real one, trusting a
// throwaway root made for this harness. Secrets are random per harness and never leave memory.
import { test } from 'node:test';
import { handleRequest } from '../../server/router.js';
import { readEnv } from '../../server/env.js';
import { contract } from '../../server/contract.js';
import { keyedHash, toHex } from '../../server/domain/auth.js';
import { createAppleVerifier } from '../../server/ports/appleVerifier.js';
import { createFakeMailer } from '../../server/ports/mailer.js';
import { createTestAppleCa } from './testAppleCa.mjs';

/** The skip reason every server test file uses when this Node has no node:sqlite. */
export const NO_SQLITE = 'node:sqlite is not available (needs Node 22.13 or newer), so the server tests are skipped';

/** `sqliteStore`, or null when node:sqlite cannot be imported. */
export const sqliteStore = await import('../../server/ports/sqliteStore.js').then((m) => m.sqliteStore, () => null);

/** A test that needs the store. Without node:sqlite it is skipped, and the reason is printed. */
export const serverTest = (name, fn) => test(name, { skip: sqliteStore ? false : NO_SQLITE }, fn);

export const SITE_URL = 'https://preview.example.test';
/** CASL footer in test emails only. Not the owner's address, and never shown on web pages. */
export const TEST_MAILING_ADDRESS = '123 Example Street, Anytown ON A1A 1A1';
export const START = 1_800_000_000; // a fixed day, so no test depends on today's date

export const randomHex = (bytes = 32) => toHex(crypto.getRandomValues(new Uint8Array(bytes)));

const q = (id, category, free, prompt) => ({
  id, category, format: category === 'behavioural' ? 'star' : category === 'prioritization' ? 'prioritization' : 'scenario',
  prompt, from: { source: 's1', note: `note for ${id}` }, free,
});
const fixtureSet = (id, count, freeIds) => ({
  id, scope: 'hospital', hospitalId: 'test-hospital', title: `Test set ${id}`, generatedOn: '2026-12-01', status: 'published',
  sources: [{ id: 's1', url: 'https://hospital.example.test/careers', title: 'Careers', fetched_on: '2026-12-01', label: 'Careers page' }],
  questions: Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const free = freeIds.includes(n);
    return q(`${id}-q${n}`, ['behavioural', 'clinical_scenario', 'prioritization'][i % 3], free, `${free ? 'FREE' : 'LOCKED'} prompt ${n} of set ${id}`);
  }),
});

/** Two small sets of our own: 7 questions (3 free) and 3 questions (1 free). Locked prompts all contain "LOCKED". */
export const QUESTION_SETS = [fixtureSet('alpha', 7, [2, 4, 6]), fixtureSet('beta', 3, [1])];

/** A `Stripe-Signature` header for `raw`, signed the way Stripe does. */
export async function stripeSignature(raw, secret, t) {
  return `t=${t},v1=${toHex(await keyedHash(secret, `${t}.${raw}`))}`;
}

/**
 * @param {{ env?: Record<string, unknown>, questionSets?: object[], wrapDb?: (db: any) => any }} [options]
 *   `env` entries replace the defaults. `wrapDb` builds the store from the database, to test another adapter.
 */
export async function createHarness({ env: overrides = {}, questionSets = QUESTION_SETS, wrapDb } = {}) {
  let now = START;
  const clock = { now: () => now, advance: (seconds) => { now += seconds; } };
  const base = sqliteStore();
  const store = wrapDb ? wrapDb(base.db) : base;
  const mailer = createFakeMailer({ mailingAddress: TEST_MAILING_ADDRESS });
  const ca = await createTestAppleCa({ now });
  const stripe = {
    calls: [],
    fail: false,
    async createCheckoutSession(params, idempotencyKey) {
      if (stripe.fail) throw new Error('fake stripe is down');
      stripe.calls.push({ params, idempotencyKey });
      return { id: `cs_fake_${stripe.calls.length}`, url: `https://checkout.example.test/pay/cs_fake_${stripe.calls.length}` };
    },
  };
  const ports = {
    store, mailer, clock, stripe,
    random: { bytes: (n) => crypto.getRandomValues(new Uint8Array(n)) },
    apple: createAppleVerifier({ root: ca.root, clock }),
  };
  // The key prefixes are joined here so no file in the repo holds a string that looks like a real key.
  const env = {
    EI_ENV: 'preview',
    SITE_URL,
    AUTH_SECRET: randomHex(),
    STRIPE_WEBHOOK_SECRET: 'wh' + 'sec_' + randomHex(16),
    ...overrides,
  };
  if (!Object.hasOwn(overrides, 'STRIPE_SECRET_KEY')) {
    const named = typeof env.EI_ENV === 'string' ? env.EI_ENV.trim() : '';
    const production = named === 'production' || ((named === '' || env.EI_ENV === undefined) && env.CF_PAGES_BRANCH === 'main');
    env.STRIPE_SECRET_KEY = 'sk_' + (production ? 'live_' : 'test_') + randomHex(12);
  }

  questionSets.forEach((set, position) => {
    base.db.prepare('INSERT INTO question_sets (id, position, full_json) VALUES (?, ?, ?)').run(set.id, position, JSON.stringify(set));
  });

  /**
   * One request through the real router.
   * @param {{ body?: unknown, headers?: Record<string, string>, cookie?: string, bearer?: string, origin?: string, ip?: string }} [options]
   *   An object body is sent as JSON. A string body is sent as it is.
   * @returns {Promise<{ status: number, headers: Headers, body: any, text: string, cookie: string|null, setCookie: string|null }>}
   */
  async function call(method, path, { body, headers = {}, cookie, bearer, origin, ip } = {}) {
    const h = new Headers(headers);
    if (cookie) h.set('cookie', `ei_session=${cookie}`);
    if (bearer) h.set('authorization', `Bearer ${bearer}`);
    if (origin) h.set('origin', origin);
    if (ip) h.set('cf-connecting-ip', ip);
    let payload;
    if (body !== undefined) {
      payload = typeof body === 'string' ? body : JSON.stringify(body);
      if (!h.has('content-type')) h.set('content-type', 'application/json');
    }
    const response = await handleRequest(new Request(SITE_URL + path, { method, headers: h, body: payload }), env, ports);
    const text = await response.text();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch { /* not JSON: the test will see body === null */ }
    const setCookie = response.headers.get('set-cookie');
    return {
      status: response.status, headers: response.headers, body: parsed, text, setCookie,
      cookie: /^ei_session=([^;]+)/.exec(setCookie ?? '')?.[1] ?? null,
    };
  }

  let ipCounter = 0;
  /** A fresh IP for each call that asks, so one test's sign-ins do not share an IP rate limit. */
  const nextIp = () => `203.0.113.${(ipCounter++ % 250) + 1}`;

  /** The newest sign-in code mailed to `email`. */
  const lastCode = (email) => mailer.messages.findLast((m) => m.to === email && m.template === 'sign-in-code')?.data.code;

  /**
   * Signs in with a mailed code, through the two real routes.
   * @returns {Promise<{ email: string, id: string, cookie: string|null, token: string|null, hasPass: boolean }>}
   */
  async function signIn(email, client = 'web') {
    const asked = await call('POST', '/api/auth/request-code', { body: { email }, ip: nextIp() });
    if (asked.status !== 200) throw new Error(`request-code answered ${asked.status}`);
    const done = await call('POST', '/api/auth/verify-code', { body: { email, code: lastCode(email), client }, ip: nextIp() });
    if (done.status !== 200) throw new Error(`verify-code answered ${done.status}`);
    const { id } = await store.first('SELECT id FROM accounts WHERE email = ?1', email);
    return { email, id, cookie: done.cookie, token: done.body.token ?? null, hasPass: done.body.hasPass };
  }

  let eventCounter = 0;
  /** Sends a Stripe event to the webhook, signed with this harness's webhook secret. */
  async function stripeEvent(type, object, { id = `evt_fake_${++eventCounter}`, secret = env.STRIPE_WEBHOOK_SECRET, at = now, livemode } = {}) {
    const live = livemode ?? (env.EI_ENV === 'production' || (env.EI_ENV === undefined && env.CF_PAGES_BRANCH === 'main'));
    const raw = JSON.stringify({ id, type, livemode: live, data: { object } });
    return call('POST', '/api/stripe/webhook', { body: raw, headers: { 'stripe-signature': await stripeSignature(raw, secret, at) } });
  }
  /** The object of a paid `checkout.session.completed` for `accountId`. */
  const paidSession = (accountId, paymentIntent, extra = {}) => ({
    id: `cs_fake_${paymentIntent}`, mode: 'payment', payment_status: 'paid', metadata: { app: contract.pass.stripeMetadataApp },
    client_reference_id: accountId, payment_intent: paymentIntent, ...extra,
  });

  /** A signed Apple transaction for our app and product. */
  const appleTransaction = (originalTransactionId, extra = {}) => ca.signTransaction({
    bundleId: contract.apple.bundleId, productId: contract.pass.appleProductId, originalTransactionId,
    transactionId: originalTransactionId, environment: 'Production', ...extra,
  });
  let noteCounter = 0;
  /** Sends a signed App Store notification about `originalTransactionId`. */
  async function appleNotification(notificationType, originalTransactionId, { notificationUUID = `note-${++noteCounter}`, transaction = {} } = {}) {
    const signedPayload = await ca.signNotification({
      notificationType, notificationUUID,
      transaction: {
        bundleId: contract.apple.bundleId, productId: contract.pass.appleProductId, originalTransactionId,
        transactionId: originalTransactionId, environment: 'Production', ...transaction,
      },
    });
    return call('POST', '/api/apple/notifications', { body: { signedPayload } });
  }

  const entitlementRow = (source, externalId) =>
    store.first('SELECT source, external_id, account_id, granted_at, revoked_at, revoke_reason FROM entitlements WHERE source = ?1 AND external_id = ?2', source, externalId);
  const count = async (table) => (await store.first(`SELECT COUNT(*) AS n FROM ${table}`)).n;

  return {
    env, ports, store, mailer, clock, stripe, ca,
    /** Read on use, so a test can hand the harness an environment the server refuses. */
    get config() { return readEnv(env); },
    call, nextIp, lastCode, signIn, stripeEvent, paidSession, appleTransaction, appleNotification, entitlementRow, count,
  };
}

/** Runs `fn` while recording everything written with console.log, info, warn, error and debug. */
export async function captureLogs(fn) {
  const names = ['log', 'info', 'warn', 'error', 'debug'];
  const original = Object.fromEntries(names.map((n) => [n, console[n]]));
  const lines = [];
  for (const n of names) console[n] = (...args) => { lines.push(args.map(String).join(' ')); };
  try {
    await fn();
  } finally {
    Object.assign(console, original);
  }
  return lines;
}
