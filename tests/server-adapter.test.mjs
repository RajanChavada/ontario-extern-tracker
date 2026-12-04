// The Cloudflare Pages Functions adapter: what it builds from `env`, and what it must never import.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contract } from '../server/contract.js';
import { fakeD1 } from './helpers/fakeD1.mjs';
import { randomHex, serverTest, SITE_URL, sqliteStore } from './helpers/harness.mjs';
import { createTestAppleCa } from './helpers/testAppleCa.mjs';

const ADAPTER = fileURLToPath(new URL('../functions/api/[[path]].js', import.meta.url));
const { onRequest } = await import('../functions/api/[[path]].js');
const { unconfiguredMailer } = await import('../server/ports/mailer.js');

const freshEnv = (extra = {}) => ({ DB: fakeD1(sqliteStore().db), EI_ENV: 'preview', SITE_URL, AUTH_SECRET: randomHex(), ...extra });
const request = (method, path, { body, headers = {} } = {}) => new Request(SITE_URL + path, {
  method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body && JSON.stringify(body),
});

/** Every file the adapter loads, found by following its import lines. */
function importGraph(entry) {
  const seen = new Map();
  const visit = (file) => {
    if (seen.has(file)) return;
    const specifiers = [...readFileSync(file, 'utf8').matchAll(/^\s*(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]/gm)]
      .map((m) => m[1] ?? m[2] ?? m[3]);
    seen.set(file, specifiers);
    for (const s of specifiers) if (s.startsWith('.') && !s.endsWith('.json')) visit(resolve(dirname(file), s));
  };
  visit(entry);
  return seen;
}

/** Cloudflare runs only web-standard code: relative imports, no Node global, never the in-memory store. */
function assertCloudflareSafe(graph) {
  for (const [file, specifiers] of graph) {
    for (const s of specifiers) {
      assert.ok(s.startsWith('.'), `${file} imports "${s}": only relative files are allowed`);
      assert.ok(!s.includes('sqliteStore'), `${file} imports the in-memory store`);
      assert.ok(existsSync(resolve(dirname(file), s)), `${file} imports "${s}", which does not exist`);
    }
    const source = readFileSync(file, 'utf8');
    // a generated data module is `export default <JSON>;`: its text is data (the guide says "the hospital's process."), never code
    if (file.includes('/shared/generated/')) assert.doesNotThrow(() => JSON.parse(source.replace(/^\/\/.*\n/gm, '').replace(/^export default /, '').replace(/;\s*$/, '')), `${file} is not pure data`);
    else assert.ok(!/\b(process\.|Buffer\b|require\()/.test(source.replace(/\/\/.*$/gm, '')), `${file} uses a Node global`);
  }
}

serverTest('the adapter and everything it loads use no Node built-in, no package and never the in-memory store', () => {
  const graph = importGraph(ADAPTER);
  const files = [...graph.keys()];
  assert.ok(files.some((f) => f.endsWith('server/router.js')) && files.some((f) => f.endsWith('handlers/stripeWebhook.js')), 'the walk reached the router and the handlers');
  assert.ok(files.length >= 20, `only ${files.length} files found`);
  assertCloudflareSafe(graph);
});

serverTest('the roundup Worker and everything it loads are Cloudflare-safe too', () => {
  const graph = importGraph(fileURLToPath(new URL('../workers/roundup/index.js', import.meta.url)));
  assert.ok([...graph.keys()].some((f) => f.endsWith('server/ports/mailer.js')), 'the walk reached the mailer');
  assertCloudflareSafe(graph);
});

serverTest('the adapter answers through the router with the D1 store from env.DB', async () => {
  const env = freshEnv();
  const reply = await onRequest({ request: request('GET', '/api/entitlement'), env });
  assert.equal(reply.status, 200);
  assert.deepEqual(await reply.json(), { signedIn: false, hasPass: false, refunded: false });
  assert.equal(reply.headers.get('cache-control'), 'no-store');
  assert.equal((await onRequest({ request: request('GET', '/api/questions'), env })).status, 200);
  assert.equal((await onRequest({ request: request('GET', '/api/nothing'), env })).status, 404);
  // The live-key guard applies here too. The prefix is joined so the repo never holds a key-like string.
  const guarded = await onRequest({ request: request('GET', '/api/entitlement'), env: freshEnv({ STRIPE_SECRET_KEY: 'sk_' + 'live_' + randomHex(8) }) });
  assert.equal(guarded.status, 500);
  // With no database bound, a route that needs one fails closed.
  const noDb = await onRequest({ request: request('GET', '/api/questions'), env: freshEnv({ DB: undefined }) });
  assert.equal(noDb.status, 503);
});

serverTest('without RESEND_API_KEY the mailer is the unconfigured one: nothing is sent and the route says so with a 503', async () => {
  await assert.rejects(unconfiguredMailer.send({ to: 'a@example.test', template: 'sign-in-code', data: { code: '123456' } }), { name: 'MailerError', code: 'mailer_not_configured' });
  const env = freshEnv();
  const error = console.error;
  const lines = [];
  // Node 22 prints an ExperimentalWarning the first time node:sqlite loads; that is Node talking, not the server.
  console.error = (...args) => { const line = args.join(' '); if (!/ExperimentalWarning/.test(line)) lines.push(line); };
  try {
    const reply = await onRequest({ request: request('POST', '/api/auth/request-code', { body: { email: 'a@example.test' } }), env });
    assert.equal(reply.status, 503);
    assert.deepEqual(await reply.json(), { error: 'email_not_sent' });
  } finally {
    console.error = error;
  }
  assert.deepEqual(lines, ['mail not sent sign-in-code mailer_not_configured']);
});

serverTest('with RESEND_API_KEY the adapter sends through Resend', async () => {
  const key = 're_' + randomHex(12);
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response('{"id":"fake"}', { status: 200 });
  };
  try {
    const reply = await onRequest({ request: request('POST', '/api/auth/request-code', { body: { email: 'a@example.test' } }), env: freshEnv({ RESEND_API_KEY: key }) });
    assert.equal(reply.status, 200);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${key}`);
  assert.match(JSON.parse(calls[0].init.body).subject, /^Your Extern Insider code is \d{6}$/);
});

serverTest('the adapter trusts only the pinned Apple root: a transaction from any other chain opens nothing', async () => {
  const ca = await createTestAppleCa({ now: Math.floor(Date.now() / 1000) });
  const jws = await ca.signTransaction({ bundleId: contract.apple.bundleId, productId: contract.pass.appleProductId, originalTransactionId: 'tx_1', environment: 'Production' });
  const reply = await onRequest({ request: request('GET', '/api/entitlement', { headers: { 'X-EI-Apple-Transaction': jws } }), env: freshEnv() });
  assert.deepEqual(await reply.json(), { signedIn: false, hasPass: false, refunded: false });
});
