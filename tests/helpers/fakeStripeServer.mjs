// A local stand-in for Stripe's API, for testing the real Stripe adapter. It listens on 127.0.0.1 only,
// records what `POST /v1/checkout/sessions` was sent, and closes itself. Nothing here talks to Stripe.
import { createServer } from 'node:http';

const PORTS = [8741, 8742, 8743, 8744, 8745, 8746, 8747, 8748, 8749];

/** Listens on the first free port of the range. Other tests may hold some of them at the same moment. */
function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('listening', () => resolve(server.address().port));
    const tryPort = (i) => {
      if (i >= PORTS.length) return reject(new Error('no free port between 8741 and 8749'));
      server.once('error', (err) => (err.code === 'EADDRINUSE' ? tryPort(i + 1) : reject(err)));
      server.listen(PORTS[i], '127.0.0.1');
    };
    tryPort(0);
  });
}

/**
 * @param {{ seconds?: number }} [options]  the server closes itself after this long, even if a test forgets to
 * @returns {Promise<{ url: string, requests: Array<{ form: Record<string, string>, authorization: string|null,
 *   idempotencyKey: string|null, contentType: string|null }>, respondWith(status: number, body: unknown): void, close(): Promise<void> }>}
 */
export async function startFakeStripeServer({ seconds = 30 } = {}) {
  const requests = [];
  let next = null;
  const server = createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const send = (status, body) => {
        // `connection: close`: the client never keeps a socket for the next fake that may reuse this port. A pooled
        // socket that this server already closed makes a POST fail with "other side closed", and fetch does not retry a POST.
        res.writeHead(status, { 'content-type': 'application/json', connection: 'close' });
        res.end(JSON.stringify(body));
      };
      if (req.method !== 'POST' || req.url !== '/v1/checkout/sessions') return send(404, { error: { message: 'not found' } });
      requests.push({
        form: Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString('utf8'))),
        authorization: req.headers.authorization ?? null,
        idempotencyKey: req.headers['idempotency-key'] ?? null,
        contentType: req.headers['content-type'] ?? null,
      });
      const id = `cs_fake_local_${requests.length}`;
      const reply = next ?? { status: 200, body: { id, url: `https://checkout.example.test/c/pay/${id}` } };
      next = null;
      send(reply.status, reply.body);
    });
  });
  const port = await listen(server);

  const close = () => new Promise((resolve) => {
    clearTimeout(timer);
    if (!server.listening) return resolve();
    server.close(() => resolve());
    server.closeAllConnections();
  });
  const timer = setTimeout(close, seconds * 1000);

  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    /** The next request gets this reply instead of a new session. */
    respondWith(status, body) { next = { status, body }; },
    close,
  };
}
