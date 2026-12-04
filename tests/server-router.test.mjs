// The router: routes, methods, the environment check, the origin rule, error replies and common headers.
import assert from 'node:assert/strict';
import { ROUTES } from '../server/router.js';
import { captureLogs, createHarness, randomHex, serverTest, SITE_URL } from './helpers/harness.mjs';

const EVERY_ROUTE = Object.entries(ROUTES).flatMap(([path, methods]) => Object.keys(methods).map((method) => ({ method, path })));

function assertCommonHeaders(reply, label) {
  assert.equal(reply.headers.get('cache-control'), 'no-store', `${label}: Cache-Control`);
  assert.equal(reply.headers.get('x-content-type-options'), 'nosniff', `${label}: X-Content-Type-Options`);
  assert.match(reply.headers.get('content-type'), /^application\/json/, `${label}: JSON content type`);
  assert.equal(reply.headers.get('access-control-allow-origin'), null, `${label}: no CORS header`);
}

serverTest('the route table is the fourteen routes of the design', () => {
  assert.deepEqual(EVERY_ROUTE.map((r) => `${r.method} ${r.path}`).sort(), [
    'GET /api/entitlement', 'GET /api/guide', 'GET /api/questions', 'POST /api/account/delete', 'POST /api/apple/link',
    'POST /api/apple/notifications', 'POST /api/auth/request-code', 'POST /api/auth/sign-out', 'POST /api/auth/verify-code',
    'POST /api/checkout', 'POST /api/signup', 'POST /api/signup/confirm', 'POST /api/stripe/webhook', 'POST /api/unsubscribe',
  ]);
});

serverTest('every reply carries the common headers: success, 4xx, 404, 405 and 500', async () => {
  const h = await createHarness();
  for (const { method, path } of EVERY_ROUTE) {
    const reply = await h.call(method, path, method === 'POST' ? { body: {} } : {});
    assert.notEqual(reply.status, 404, `${method} ${path} is routed`);
    assert.notEqual(reply.status, 405, `${method} ${path} is routed`);
    assertCommonHeaders(reply, `${method} ${path}`);
  }
  assertCommonHeaders(await h.call('GET', '/api/nothing-here'), '404');
  assertCommonHeaders(await h.call('GET', '/api/signup'), '405');
});

serverTest('an unknown route is a 404 and a wrong method is a 405 that names the allowed one', async () => {
  const h = await createHarness();
  for (const path of ['/api/nothing-here', '/api', '/api/', '/api/signup/', '/api/entitlement/x', '/', '/api/constructor', '/api/__proto__']) {
    const reply = await h.call('GET', path);
    assert.equal(reply.status, 404, path);
    assert.deepEqual(reply.body, { error: 'not_found' });
  }
  const wrong = await h.call('GET', '/api/auth/request-code');
  assert.equal(wrong.status, 405);
  assert.deepEqual(wrong.body, { error: 'method_not_allowed' });
  assert.equal(wrong.headers.get('allow'), 'POST');
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD']) {
    const reply = await h.call(method, '/api/entitlement', method === 'HEAD' ? {} : { body: {} });
    assert.equal(reply.status, 405, method);
    assert.equal(reply.headers.get('allow'), 'GET');
  }
});

serverTest('live-key guard: a live Stripe key in a preview environment gives 500 on every route', async () => {
  // Joined here so the repo never holds a string that looks like a live key.
  for (const prefix of ['sk_' + 'live_', 'rk_' + 'live_']) {
    const h = await createHarness({ env: { STRIPE_SECRET_KEY: prefix + randomHex(12) } });
    for (const { method, path } of [...EVERY_ROUTE, { method: 'GET', path: '/api/nothing-here' }, { method: 'GET', path: '/api/signup' }]) {
      const reply = await h.call(method, path, method === 'POST' ? { body: {} } : {});
      assert.equal(reply.status, 500, `${method} ${path}`);
      assert.deepEqual(reply.body, { error: 'misconfigured' });
      assertCommonHeaders(reply, `${method} ${path}`);
    }
  }
});

serverTest('a test Stripe key in production, or a live key in preview, is refused with a clear log that never contains the key', async () => {
  const testKey = 'sk_' + 'test_' + randomHex(12);
  const liveKey = 'sk_' + 'live_' + randomHex(12);
  const cases = [
    { env: { EI_ENV: 'production', EI_LAUNCH: '1', STRIPE_PRICE_ID: 'price_fake', STRIPE_SECRET_KEY: testKey }, key: testKey, kind: /test key/, where: /production/ },
    { env: { STRIPE_SECRET_KEY: liveKey }, key: liveKey, kind: /live key/, where: /not production/ },
  ];
  for (const c of cases) {
    let reply;
    const lines = await captureLogs(async () => {
      const h = await createHarness({ env: c.env });
      reply = await h.call('GET', '/api/entitlement');
    });
    assert.equal(reply.status, 500);
    assert.deepEqual(reply.body, { error: 'misconfigured' });
    assert.ok(lines.some((line) => line.startsWith('api misconfigured ') && c.kind.test(line) && c.where.test(line)), lines.join('\n'));
    assert.ok(lines.every((line) => !line.includes(c.key)), 'the key itself must not be logged');
  }
});

serverTest('the environment is read on every request: a missing secret or site URL is a 500', async () => {
  for (const env of [{ AUTH_SECRET: '' }, { AUTH_SECRET: 'too-short' }, { SITE_URL: '' }, { SITE_URL: 'not a url' }]) {
    const h = await createHarness({ env: { AUTH_SECRET: randomHex(), ...env } });
    const reply = await h.call('GET', '/api/entitlement');
    assert.equal(reply.status, 500, JSON.stringify(Object.keys(env)));
    assert.deepEqual(reply.body, { error: 'misconfigured' });
  }
  // The same harness starts to fail the moment its environment changes.
  const h = await createHarness();
  assert.equal((await h.call('GET', '/api/entitlement')).status, 200);
  h.env.AUTH_SECRET = '';
  assert.equal((await h.call('GET', '/api/entitlement')).status, 500);
});

serverTest('production serves nothing until EI_LAUNCH is 1, and then needs its own price id', async () => {
  const closed = await createHarness({ env: { EI_ENV: 'production', STRIPE_PRICE_ID: 'price_fake' } });
  for (const { method, path } of EVERY_ROUTE) {
    const reply = await closed.call(method, path, method === 'POST' ? { body: {} } : {});
    assert.equal(reply.status, 404, `${method} ${path}`);
    assert.deepEqual(reply.body, { error: 'not_found' });
  }
  const open = await createHarness({ env: { EI_ENV: 'production', EI_LAUNCH: '1', STRIPE_PRICE_ID: 'price_fake' } });
  assert.equal((await open.call('GET', '/api/entitlement')).status, 200);
  const noPrice = await createHarness({ env: { EI_ENV: 'production', EI_LAUNCH: '1' } });
  assert.equal((await noPrice.call('GET', '/api/entitlement')).status, 500);
  // The branch name decides when EI_ENV is not set.
  const main = await createHarness({ env: { EI_ENV: undefined, CF_PAGES_BRANCH: 'main' } });
  assert.equal((await main.call('GET', '/api/entitlement')).status, 404);
  const branch = await createHarness({ env: { EI_ENV: undefined, CF_PAGES_BRANCH: 'feat/x' } });
  assert.equal((await branch.call('GET', '/api/entitlement')).status, 200);
});

serverTest('a cookie request from another website is refused and changes nothing', async () => {
  const h = await createHarness();
  const user = await h.signIn('owner@example.test');
  for (const origin of ['https://evil.example.test', 'null', SITE_URL + '.evil.example.test', SITE_URL.replace('https:', 'http:')]) {
    for (const path of ['/api/account/delete', '/api/auth/sign-out', '/api/checkout']) {
      const reply = await h.call('POST', path, { cookie: user.cookie, origin, body: {} });
      assert.equal(reply.status, 403, `${path} from ${origin}`);
      assert.deepEqual(reply.body, { error: 'forbidden_origin' });
    }
  }
  assert.equal(await h.count('accounts'), 1, 'the account was not deleted');
  assert.equal(h.stripe.calls.length, 0, 'no checkout was started');
  assert.equal((await h.call('GET', '/api/entitlement', { cookie: user.cookie })).body.signedIn, true, 'the session was not ended');

  // A route with no session is covered too: another website cannot post a sign-up for its visitor.
  const signup = await h.call('POST', '/api/signup', { origin: 'https://evil.example.test', body: { email: 'x@example.test', surface: 'web-home', consentVersion: 'any' } });
  assert.equal(signup.status, 403);
  assert.equal(await h.count('subscribers'), 0);
});

serverTest('the website itself, the app with a bearer token, and callers with no Origin are let through', async () => {
  const h = await createHarness();
  const web = await h.signIn('web@example.test');
  assert.equal((await h.call('POST', '/api/checkout', { cookie: web.cookie, origin: SITE_URL, body: {} })).status, 200, 'same origin');
  assert.equal((await h.call('POST', '/api/checkout', { cookie: web.cookie, body: {} })).status, 200, 'no Origin header');
  // Reads are not state changes, so the origin rule does not apply to GET.
  assert.equal((await h.call('GET', '/api/entitlement', { cookie: web.cookie, origin: 'https://evil.example.test' })).status, 200);

  const app = await h.signIn('app@example.test', 'ios');
  assert.equal((await h.call('POST', '/api/account/delete', { bearer: app.token, body: {} })).status, 200, 'the app sends no Origin');
  const app2 = await h.signIn('app2@example.test', 'ios');
  assert.equal((await h.call('POST', '/api/account/delete', { bearer: app2.token, origin: 'capacitor://localhost', body: {} })).status, 200, 'a bearer token is not subject to the origin rule');
  // A made-up bearer token gets past the origin rule and no further.
  assert.equal((await h.call('POST', '/api/account/delete', { bearer: 'made-up', cookie: web.cookie, origin: 'https://evil.example.test', body: {} })).status, 401);
  assert.equal(await h.count('accounts'), 1, 'only the website account is left');
});

serverTest('an unexpected error is a bare 500, and the log line holds no detail', async () => {
  const h = await createHarness();
  const user = await h.signIn('careful@example.test');
  h.ports.store.first = async () => { throw new Error(`boom careful@example.test ${user.cookie}`); };
  let reply;
  const lines = await captureLogs(async () => { reply = await h.call('GET', '/api/entitlement', { cookie: user.cookie }); });
  assert.equal(reply.status, 500);
  assert.equal(reply.text, '{"error":"internal"}');
  assertCommonHeaders(reply, '500');
  assert.deepEqual(lines, ['api 500 GET /api/entitlement Error']);
});

serverTest('body rules: JSON only, an object only, and at most 16 KB', async () => {
  const h = await createHarness();
  const post = (options) => h.call('POST', '/api/auth/request-code', options);
  assert.equal((await post({ body: 'email=a@example.test', headers: { 'content-type': 'application/x-www-form-urlencoded' } })).status, 415);
  assert.equal((await post({ body: '{"email":' })).status, 400);
  assert.equal((await post({ body: '["a@example.test"]' })).status, 400);
  assert.equal((await post({ body: '"a@example.test"' })).status, 400);
  assert.equal((await post({ body: { email: 'not-an-email' } })).status, 400);
  const big = await post({ body: { email: 'a@example.test', padding: 'x'.repeat(17 * 1024) } });
  assert.equal(big.status, 413);
  assert.deepEqual(big.body, { error: 'too_large' });
  assert.equal((await post({ body: { email: 'a@example.test' }, headers: { 'content-length': '99999' } })).status, 413, 'a declared length over the limit is refused before reading');
  assert.equal(h.mailer.messages.length, 0);
  assert.equal((await post({ body: { email: ' A@Example.Test ', unknownField: true } })).status, 200, 'unknown fields are ignored');
  assert.equal(h.mailer.messages[0].to, 'a@example.test', 'the email is trimmed and lower-cased');
});
