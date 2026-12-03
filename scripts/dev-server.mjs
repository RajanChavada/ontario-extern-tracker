#!/usr/bin/env node
// A local server for browser tests and hand checks. It closes itself after `seconds`.
//   node scripts/dev-server.mjs --dist dist --port 8741 --seconds 600
// It serves the built site from `dist` the way Cloudflare Pages does (clean URLs, the headers from dist/_headers,
// so the real CSP applies in the browser) and it serves /api/* through the real router with stand-ins:
// an in-memory database with the real migration, a mailer that only keeps messages, a fake Stripe and a fake
// Apple verifier. Secrets are made at start and never written to disk. Nothing here reaches the internet.
// It listens on 127.0.0.1 only, on ports 8741 to 8749.
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readEnv } from '../server/env.js';
import { handleRequest } from '../server/router.js';
import { keyedHash, toHex } from '../server/domain/auth.js';
import { createFakeMailer } from '../server/ports/mailer.js';
import { sqliteStore } from '../server/ports/sqliteStore.js';
import { systemClock, systemRandom } from '../server/ports/system.js';

const HOST = '127.0.0.1';
const PORTS = [8741, 8742, 8743, 8744, 8745, 8746, 8747, 8748, 8749];
const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const FAKE_STRIPE_TITLE = 'Fake Stripe test page, no real payment';
const STRIPE_EVENT_TYPES = ['charge.refunded', 'charge.dispute.created'];
const MAX_BODY_BYTES = 1024 * 1024;

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.ics': 'text/calendar; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

const randomHex = (bytes) => toHex(systemRandom.bytes(bytes));
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Reads a Cloudflare Pages `_headers` file. A line that starts at the margin is a path pattern, and the
 * indented `Name: value` lines under it are its headers. Rules for another host (a full URL) are left out.
 * @returns {Array<{ match: RegExp, headers: Array<[string, string]> }>}
 */
export function parseHeadersFile(text) {
  const rules = [];
  let current = null;
  for (const line of text.split('\n')) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      const pattern = line.trim();
      // `*` matches anything, `:name` matches one path segment.
      const source = pattern.split('*').map((part) => part.split(/:[A-Za-z]\w*/).map(escapeRegex).join('[^/]+')).join('.*');
      current = { match: new RegExp(`^${source}$`), headers: [] };
      if (pattern.startsWith('/')) rules.push(current);
      continue;
    }
    const colon = line.indexOf(':');
    if (current && colon > 0) current.headers.push([line.slice(0, colon).trim(), line.slice(colon + 1).trim()]);
  }
  return rules;
}

/** The file a clean URL stands for: `/` is index.html, `/pass` is pass.html, `/p/x` is p/x.html. null when none. */
function findFile(dist, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  // Cloudflare does not serve its own control files, and nothing outside dist is ever read.
  if (decoded.includes('\0') || /^\/_(headers|redirects|routes\.json)$/.test(decoded)) return null;
  const target = resolve(dist, '.' + normalize('/' + decoded));
  if (target !== dist && !target.startsWith(dist + sep)) return null;
  const candidates = decoded.endsWith('/') ? [join(target, 'index.html')] : [target, `${target}.html`, join(target, 'index.html')];
  return candidates.find((file) => existsSync(file) && statSync(file).isFile()) ?? null;
}

function readBody(req) {
  return new Promise((done, fail) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) return req.destroy(new Error('body too large'));
      chunks.push(chunk);
    });
    req.on('end', () => done(Buffer.concat(chunks)));
    req.on('error', fail);
  });
}

function listen(server, ports) {
  return new Promise((done, fail) => {
    server.once('listening', () => done(server.address().port));
    const tryPort = (i) => {
      if (i >= ports.length) return fail(new Error(`dev server: no free port in ${ports.join(', ')}`));
      server.once('error', (err) => (err.code === 'EADDRINUSE' ? tryPort(i + 1) : fail(err)));
      server.listen(ports[i], HOST);
    };
    tryPort(0);
  });
}

/** The question sets a preview shows: published ones and samples. Empty when scripts/questions.mjs is not there. */
async function defaultQuestionSets() {
  let load;
  try {
    load = (await import('./questions.mjs')).loadQuestionSets;
  } catch {
    return [];
  }
  try {
    return (await load({ includeSamples: true })).filter((set) => set.sample === true || set.status === 'published');
  } catch (err) {
    console.error(`dev server: no question sets loaded (${err.message})`);
    return [];
  }
}

/**
 * A stand-in for Apple's signature check, for the dev server only. It reads the payload of a JWS and checks
 * nothing, so a purchase made with Xcode's local StoreKit testing can be tried against this server.
 * Xcode's own environment name is reported as Sandbox. Never use this outside this file.
 * @returns {import('../server/types.js').AppleVerifier}
 */
function fakeAppleVerifier() {
  const payload = (jws) => {
    try {
      const value = JSON.parse(Buffer.from(String(jws).split('.')[1] ?? '', 'base64url').toString('utf8'));
      return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;
    } catch {
      return null;
    }
  };
  const transaction = (jws) => {
    const tx = payload(jws);
    return tx && { ...tx, environment: tx.environment === 'Xcode' ? 'Sandbox' : tx.environment };
  };
  return {
    verifyTransaction: async (jws) => transaction(jws),
    async verifyNotification(signedPayload) {
      const note = payload(signedPayload);
      if (typeof note?.notificationType !== 'string' || typeof note.notificationUUID !== 'string') return null;
      const nested = note.data?.signedTransactionInfo;
      return { ...note, transaction: nested == null ? null : transaction(nested) };
    },
  };
}

/**
 * Starts the server. It closes itself after `seconds`, or when `close()` is called.
 * @param {{ dist?: string, port?: number, seconds?: number, questionSets?: object[], now?: number | (() => number) }} [options]
 *   `port` must be one of 8741 to 8749. Without it the first free one is used. `now` replaces the clock:
 *   unix seconds, or a function that returns them.
 * @returns {Promise<{ url: string, port: number, close(): Promise<void>, mailer: ReturnType<typeof createFakeMailer>,
 *   store: ReturnType<typeof sqliteStore>, stripe: object, config: import('../server/types.js').Config }>}
 */
export async function startDevServer({ dist = join(REPO_ROOT, 'dist'), port, seconds = 600, questionSets, now } = {}) {
  if (port !== undefined && !PORTS.includes(port)) throw new Error('dev server: the port must be one of 8741 to 8749');
  if (!(seconds > 0)) throw new Error('dev server: seconds must be more than 0');
  const root = resolve(dist);
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`dev server: no built site at ${root}`);

  const headerRules = existsSync(join(root, '_headers')) ? parseHeadersFile(readFileSync(join(root, '_headers'), 'utf8')) : [];
  const clock = { now: typeof now === 'function' ? now : typeof now === 'number' ? () => now : systemClock.now };
  const store = sqliteStore();
  const mailer = createFakeMailer();
  const sets = questionSets ?? await defaultQuestionSets();
  sets.forEach((set, position) => {
    store.db.prepare('INSERT INTO question_sets (id, position, full_json) VALUES (?, ?, ?)').run(set.id, position, JSON.stringify(set));
  });

  let url = '';
  // Made here, kept in memory, gone when the process ends. The key prefix is joined so no file holds a key-like string.
  const env = {
    EI_ENV: 'preview',
    AUTH_SECRET: randomHex(32),
    STRIPE_SECRET_KEY: `fake-dev-server-key-${randomHex(8)}`,
    STRIPE_WEBHOOK_SECRET: 'wh' + 'sec_' + randomHex(24),
    SITE_URL: '',
  };

  // ---- fake Stripe: sessions live in memory, and "paying" delivers a signed webhook to the real router
  const sessions = new Map();
  const byIdempotencyKey = new Map();
  let eventCount = 0;
  const stripe = {
    sessions,
    /** Like Stripe, the same idempotency key gives the same session. */
    async createCheckoutSession(params, idempotencyKey) {
      let session = byIdempotencyKey.get(idempotencyKey);
      if (!session) {
        const n = sessions.size + 1;
        session = { id: `cs_fake_${n}`, paymentIntent: `pi_fake_${n}`, params, paid: false };
        sessions.set(session.id, session);
        byIdempotencyKey.set(idempotencyKey, session);
      }
      return { id: session.id, url: `${url}/__fake-stripe/pay/${session.id}` };
    },
    /** Signs an event with this server's webhook secret and posts it to the webhook route. Returns the status. */
    async deliver(type, object, id = `evt_fake_${++eventCount}`) {
      const raw = JSON.stringify({ id, type, data: { object } });
      const t = clock.now();
      const signature = `t=${t},v1=${toHex(await keyedHash(env.STRIPE_WEBHOOK_SECRET, `${t}.${raw}`))}`;
      const request = new Request(`${url}/api/stripe/webhook`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': signature }, body: raw,
      });
      return (await handleRequest(request, env, ports)).status;
    },
    /** What pressing "Pay" does: the paid event for that session. */
    async pay(sessionId) {
      const session = sessions.get(sessionId);
      if (!session) return 404;
      const status = await stripe.deliver('checkout.session.completed', {
        id: session.id, mode: 'payment', payment_status: 'paid', metadata: { app: session.params.metadataApp },
        client_reference_id: session.params.clientReferenceId, payment_intent: session.paymentIntent,
      }, `evt_fake_paid_${session.id}`);
      if (status === 200) session.paid = true;
      return status;
    },
    /** A full refund or a dispute for a payment intent. */
    refundOrDispute(type, paymentIntent) {
      return type === 'charge.refunded'
        ? stripe.deliver(type, { id: `ch_fake_${paymentIntent}`, payment_intent: paymentIntent, refunded: true })
        : stripe.deliver(type, { id: `dp_fake_${paymentIntent}`, payment_intent: paymentIntent });
    },
  };
  const ports = { store, mailer, clock, random: systemRandom, stripe, apple: fakeAppleVerifier() };

  const send = (res, status, headers, body) => {
    res.writeHead(status, headers);
    res.end(body);
  };
  const sendJson = (res, status, value) => send(res, status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, JSON.stringify(value));
  const sendText = (res, status, text) => send(res, status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }, text);
  const redirect = (res, location) => send(res, 303, { location, 'cache-control': 'no-store' }, '');

  async function api(req, res) {
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const response = await handleRequest(new Request(url + req.url, { method: req.method, headers, body: hasBody ? await readBody(req) : undefined }), env, ports);
    const out = {};
    response.headers.forEach((value, name) => { if (name !== 'set-cookie') out[name] = value; });
    const cookies = response.headers.getSetCookie();
    if (cookies.length > 0) out['set-cookie'] = cookies;
    send(res, response.status, out, Buffer.from(await response.arrayBuffer()));
  }

  async function fakeStripePage(req, res, pathname) {
    const [, id, action] = /^\/__fake-stripe\/pay\/([^/]+)(?:\/(complete|cancel))?$/.exec(pathname) ?? [];
    const session = sessions.get(id);
    if (req.method !== 'GET' || !session) return sendText(res, 404, 'No such fake Stripe session.');
    if (action === 'cancel') return redirect(res, session.params.cancelUrl);
    if (action === 'complete') {
      const status = await stripe.pay(id);
      return status === 200 ? redirect(res, session.params.successUrl) : sendText(res, 500, `The webhook answered ${status}.`);
    }
    send(res, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }, `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${FAKE_STRIPE_TITLE}</title></head>
<body>
<h1>${FAKE_STRIPE_TITLE}</h1>
<p>This page stands in for Stripe Checkout on the local dev server. It asks for no card and no money moves.</p>
<p>Session <code id="session">${session.id}</code>, payment intent <code id="payment-intent">${session.paymentIntent}</code>.</p>
<p><a id="pay" href="/__fake-stripe/pay/${session.id}/complete">Pay</a></p>
<p><a id="cancel" href="/__fake-stripe/pay/${session.id}/cancel">Cancel</a></p>
</body></html>
`);
  }

  // The two helper routes below exist only on this dev server.
  async function devRoute(req, res, pathname) {
    if (pathname === '/__dev/mail' && req.method === 'GET') return sendJson(res, 200, mailer.messages);
    if (pathname === '/__dev/stripe-event' && req.method === 'POST') {
      let body;
      try {
        body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      } catch {
        return sendJson(res, 400, { error: 'bad_request' });
      }
      // With no payment intent named, the newest paid session is meant.
      const paymentIntent = body?.paymentIntent ?? [...sessions.values()].findLast((s) => s.paid)?.paymentIntent;
      if (!STRIPE_EVENT_TYPES.includes(body?.type) || typeof paymentIntent !== 'string') return sendJson(res, 400, { error: 'bad_request' });
      return sendJson(res, 200, { delivered: true, status: await stripe.refundOrDispute(body.type, paymentIntent), paymentIntent });
    }
    sendText(res, 404, 'No such dev route.');
  }

  function staticFile(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method not allowed.');
    const found = findFile(root, pathname);
    const file = found ?? join(root, '404.html');
    const headers = { 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream' };
    for (const rule of headerRules) {
      if (rule.match.test(pathname)) for (const [name, value] of rule.headers) headers[name.toLowerCase()] = value;
    }
    if (!found && !existsSync(file)) return send(res, 404, { ...headers, 'content-type': 'text/plain; charset=utf-8' }, 'Not found.');
    send(res, found ? 200 : 404, headers, req.method === 'HEAD' ? '' : readFileSync(file));
  }

  const server = createServer(async (req, res) => {
    // One request per connection, so a test that starts a second server on the same port never reuses a dead socket.
    res.setHeader('connection', 'close');
    try {
      const { pathname } = new URL(req.url, url);
      if (pathname === '/api' || pathname.startsWith('/api/')) return await api(req, res);
      if (pathname.startsWith('/__fake-stripe/')) return await fakeStripePage(req, res, pathname);
      if (pathname.startsWith('/__dev/')) return await devRoute(req, res, pathname);
      staticFile(req, res, pathname);
    } catch {
      if (!res.headersSent) sendText(res, 500, 'The dev server could not answer this request.');
      else res.end();
    }
  });

  const listeningPort = await listen(server, port === undefined ? PORTS : [port]);
  url = `http://${HOST}:${listeningPort}`;
  env.SITE_URL = url;

  let closing = null;
  const close = () => {
    closing ??= new Promise((done) => {
      clearTimeout(timer);
      server.close(() => done());
      server.closeAllConnections();
    });
    return closing;
  };
  const timer = setTimeout(close, seconds * 1000);

  return { url, port: listeningPort, close, mailer, store, stripe, config: readEnv(env) };
}

async function main(argv) {
  const option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
  const seconds = Number(option('--seconds') ?? 600);
  const server = await startDevServer({
    dist: option('--dist'),
    port: option('--port') === undefined ? undefined : Number(option('--port')),
    seconds,
  });
  console.log(`${server.url}  (dev server: fake Stripe, fake mailer, in-memory database; closes itself in ${seconds} s)`);
  console.log(`${server.url}/__dev/mail  lists the messages the fake mailer kept`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
