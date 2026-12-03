// The local dev server (static site + the real router + fakes) and the question seed script.
// Every request here goes to 127.0.0.1. The site it serves is a few files written to a temp folder.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { QUESTION_SETS, serverTest, sqliteStore } from './helpers/harness.mjs';

const CSP = "default-src 'self'; script-src 'self'; frame-ancestors 'none'";
const HEADERS_FILE = `/*
  Content-Security-Policy: ${CSP}
  X-Content-Type-Options: nosniff

# rules for another host must not apply here
https://:project.pages.dev/*
  X-Robots-Tag: noindex

/assets/*
  Cache-Control: public, max-age=300, must-revalidate
`;

function makeSite() {
  const dist = mkdtempSync(join(tmpdir(), 'ei-dev-site-'));
  mkdirSync(join(dist, 'p'));
  mkdirSync(join(dist, 'assets'));
  mkdirSync(join(dist, 'questions'));
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>home page</title>');
  writeFileSync(join(dist, 'pass.html'), '<!doctype html><title>pass page</title>');
  writeFileSync(join(dist, 'p', 'x.html'), '<!doctype html><title>posting x</title>');
  writeFileSync(join(dist, 'questions', 'index.html'), '<!doctype html><title>questions index</title>');
  writeFileSync(join(dist, '404.html'), '<!doctype html><title>not found page</title>');
  writeFileSync(join(dist, 'assets', 'site.js'), 'export const ok = true;\n');
  writeFileSync(join(dist, '_headers'), HEADERS_FILE);
  return dist;
}

async function withDevServer(options, fn) {
  const { startDevServer } = await import('../scripts/dev-server.mjs');
  const dist = makeSite();
  const server = await startDevServer({ dist, seconds: 30, questionSets: QUESTION_SETS, ...options });
  try {
    await fn(server, { startDevServer, dist });
  } finally {
    await server.close();
    rmSync(dist, { recursive: true, force: true });
  }
}
const unreachable = (url) => fetch(url).then(() => false, () => true);

serverTest('the dev server serves the built site with clean URLs and the headers from _headers', async () => {
  await withDevServer({}, async (server) => {
    assert.match(server.url, /^http:\/\/127\.0\.0\.1:874[1-9]$/);
    assert.equal(server.url, `http://127.0.0.1:${server.port}`);
    const pages = { '/': 'home page', '/pass': 'pass page', '/p/x': 'posting x', '/pass.html': 'pass page', '/questions': 'questions index', '/questions/': 'questions index' };
    for (const [path, title] of Object.entries(pages)) {
      const reply = await fetch(server.url + path);
      assert.equal(reply.status, 200, path);
      assert.ok((await reply.text()).includes(title), path);
      assert.match(reply.headers.get('content-type'), /^text\/html/);
      assert.equal(reply.headers.get('content-security-policy'), CSP, `${path} carries the CSP from _headers`);
      assert.equal(reply.headers.get('x-robots-tag'), null, 'a rule for another host is not applied');
    }
    const script = await fetch(`${server.url}/assets/site.js`);
    assert.match(script.headers.get('content-type'), /^text\/javascript/);
    assert.equal(script.headers.get('cache-control'), 'public, max-age=300, must-revalidate');

    for (const path of ['/nope', '/p/nope', '/_headers', '/..%2f..%2fpackage.json', '/%2e%2e/%2e%2e/package.json', '/%zz']) {
      const reply = await fetch(server.url + path);
      assert.equal(reply.status, 404, path);
      assert.ok((await reply.text()).includes('not found page'), `${path} shows 404.html`);
      assert.equal(reply.headers.get('content-security-policy'), CSP);
    }
    assert.equal((await fetch(`${server.url}/pass`, { method: 'POST' })).status, 405);
  });
});

serverTest('the dev server signs in, completes a fake checkout that turns the pass on, and takes a fake refund', async () => {
  await withDevServer({}, async (server) => {
    const api = async (method, path, { body, cookie } = {}) => {
      const reply = await fetch(server.url + path, {
        method, redirect: 'manual',
        headers: { ...(body ? { 'content-type': 'application/json', origin: server.url } : {}), ...(cookie ? { cookie } : {}) },
        body: body && JSON.stringify(body),
      });
      return { status: reply.status, headers: reply.headers, body: await reply.json().catch(() => null) };
    };

    const start = await api('GET', '/api/entitlement');
    assert.equal(start.status, 200);
    assert.deepEqual(start.body, { signedIn: false, hasPass: false, refunded: false });
    assert.equal(start.headers.get('cache-control'), 'no-store');
    assert.equal((await api('GET', '/api/questions')).body.access, 'sample');
    assert.equal(server.config.environment, 'preview');
    assert.equal(server.config.siteUrl, server.url);

    // Sign in. The code is read from the dev mail route, as a browser test would.
    const email = 'dev@example.test';
    assert.equal((await api('POST', '/api/auth/request-code', { body: { email } })).status, 200);
    const mail = await api('GET', '/__dev/mail');
    assert.equal(mail.body.length, 1);
    assert.equal(mail.body[0].to, email);
    assert.deepEqual(mail.body, JSON.parse(JSON.stringify(server.mailer.messages)));
    const verified = await api('POST', '/api/auth/verify-code', { body: { email, code: mail.body[0].data.code, client: 'web' } });
    assert.equal(verified.status, 200);
    const cookie = verified.headers.getSetCookie()[0].split(';')[0];
    assert.match(cookie, /^ei_session=.{43}$/);

    // Checkout sends the browser to the fake Stripe page on this same server.
    const checkout = await api('POST', '/api/checkout', { cookie, body: {} });
    assert.equal(checkout.status, 200);
    assert.equal(checkout.body.url, `${server.url}/__fake-stripe/pay/cs_fake_1`);
    const page = await (await fetch(checkout.body.url)).text();
    assert.ok(page.includes('<title>Fake Stripe test page, no real payment</title>'));
    const payLink = /<a id="pay" href="([^"]+)">Pay<\/a>/.exec(page)[1];
    const cancelLink = /<a id="cancel" href="([^"]+)">Cancel<\/a>/.exec(page)[1];
    assert.ok(page.includes('pi_fake_1'));

    const cancelled = await fetch(server.url + cancelLink, { redirect: 'manual' });
    assert.equal(cancelled.status, 303);
    assert.equal(cancelled.headers.get('location'), `${server.url}/pass`);
    assert.equal((await api('GET', '/api/entitlement', { cookie })).body.hasPass, false, 'cancel pays nothing');

    const paid = await fetch(server.url + payLink, { redirect: 'manual' });
    assert.equal(paid.status, 303);
    assert.equal(paid.headers.get('location'), `${server.url}/pass/active`);
    assert.deepEqual((await api('GET', '/api/entitlement', { cookie })).body, { signedIn: true, email, hasPass: true, refunded: false });
    assert.equal((await api('GET', '/api/questions', { cookie })).body.access, 'full');
    assert.deepEqual(await server.store.first('SELECT source, external_id FROM entitlements'), { source: 'stripe', external_id: 'pi_fake_1' });
    assert.equal(server.stripe.sessions.get('cs_fake_1').paid, true);
    assert.equal((await api('POST', '/api/checkout', { cookie, body: {} })).status, 409);

    // The dev route for a refund. A wrong type is refused. With no payment intent it means the newest paid one.
    assert.equal((await api('POST', '/__dev/stripe-event', { body: { type: 'customer.created', paymentIntent: 'pi_fake_1' } })).status, 400);
    assert.equal((await api('GET', '/__dev/stripe-event')).status, 404);
    const refund = await api('POST', '/__dev/stripe-event', { body: { type: 'charge.refunded' } });
    assert.deepEqual(refund.body, { delivered: true, status: 200, paymentIntent: 'pi_fake_1' });
    assert.deepEqual((await api('GET', '/api/entitlement', { cookie })).body, { signedIn: true, email, hasPass: false, refunded: true });
    const dispute = await api('POST', '/__dev/stripe-event', { body: { type: 'charge.dispute.created', paymentIntent: 'pi_other' } });
    assert.equal(dispute.body.status, 200);
    assert.equal((await server.store.first("SELECT revoke_reason FROM entitlements WHERE external_id = 'pi_other'")).revoke_reason, 'dispute');

    assert.equal((await fetch(`${server.url}/__fake-stripe/pay/cs_fake_99`)).status, 404);
    // The real router's rules still apply on this server: another website's POST is refused.
    const foreign = await fetch(`${server.url}/api/auth/sign-out`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example.test', cookie }, body: '{}' });
    assert.equal(foreign.status, 403);
  });
});

serverTest('the dev server closes on request and by itself, keeps to its ports, and makes new secrets each start', async () => {
  let firstSecret;
  await withDevServer({}, async (server, { startDevServer, dist }) => {
    firstSecret = server.config.authSecret;
    assert.match(server.config.authSecret, /^[0-9a-f]{64}$/);
    await assert.rejects(startDevServer({ dist, port: 3000 }), /8741 to 8749/);
    await assert.rejects(startDevServer({ dist: join(dist, 'missing') }), /no built site/);
    await assert.rejects(startDevServer({ dist, port: server.port, seconds: 5 }), /no free port/);
    await server.close();
    await server.close(); // safe to call twice
    assert.equal(await unreachable(`${server.url}/`), true, 'closed on request');
  });
  await withDevServer({ seconds: 0.3 }, async (server) => {
    assert.notEqual(server.config.authSecret, firstSecret);
    assert.equal((await fetch(`${server.url}/`)).status, 200);
    await new Promise((done) => setTimeout(done, 700));
    assert.equal(await unreachable(`${server.url}/`), true, 'closed by itself after its time');
  });
});

serverTest('the seed script prints SQL for published, non-sample sets only, and the SQL runs as it is', async () => {
  const { seedSql } = await import('../scripts/seed-questions.mjs');
  const published = structuredClone(QUESTION_SETS[0]);
  published.title = "St. Michael's set, with 'quotes' and a ; semicolon";
  const sets = [
    { ...structuredClone(QUESTION_SETS[1]), id: 'a-draft', status: 'draft' },
    published,
    { ...structuredClone(QUESTION_SETS[1]), id: 'a-sample', sample: true },
    { ...structuredClone(QUESTION_SETS[1]), id: 'too-small', questions: QUESTION_SETS[1].questions.slice(0, 2) },
    structuredClone(QUESTION_SETS[1]),
  ];
  const sql = seedSql(sets);
  assert.ok(!sql.includes('a-draft') && !sql.includes('a-sample') && !sql.includes('too-small'));

  const store = sqliteStore();
  store.db.prepare('INSERT INTO question_sets (id, position, full_json) VALUES (?, ?, ?)').run('retired', 0, '{}');
  store.db.prepare('INSERT INTO question_sets (id, position, full_json) VALUES (?, ?, ?)').run('beta', 7, '{"old":true}');
  store.db.exec(sql);
  store.db.exec(sql); // safe to run again
  const rows = await store.all('SELECT id, position, full_json FROM question_sets ORDER BY position');
  assert.deepEqual(rows.map((r) => [r.id, r.position]), [['alpha', 0], ['beta', 1]]);
  assert.deepEqual(JSON.parse(rows[0].full_json), published, 'quotes survive');
  assert.deepEqual(JSON.parse(rows[1].full_json), QUESTION_SETS[1], 'an older copy is replaced');

  const empty = sqliteStore();
  empty.db.prepare('INSERT INTO question_sets (id, position, full_json) VALUES (?, ?, ?)').run('retired', 0, '{}');
  empty.db.exec(seedSql([]));
  assert.deepEqual(await empty.all('SELECT id FROM question_sets'), []);
});
