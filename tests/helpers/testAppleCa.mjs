// A throwaway certificate authority for the Apple tests: root, intermediate and leaf, made in memory when a
// test starts and gone when it ends. Nothing here is written to disk and no key or certificate is committed.
// The certificates are written as DER by hand and signed with Web Crypto.

const encoder = new TextEncoder();

export const LEAF_MARKER_OID = '1.2.840.113635.100.6.11.1';
export const INTERMEDIATE_MARKER_OID = '1.2.840.113635.100.6.2.1';
const ECDSA_WITH = { 'SHA-256': '1.2.840.10045.4.3.2', 'SHA-384': '1.2.840.10045.4.3.3' };

const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

function tlv(tag, ...parts) {
  const body = concat(...parts);
  const length = body.length < 0x80 ? [body.length]
    : body.length < 0x100 ? [0x81, body.length]
    : [0x82, body.length >> 8, body.length & 0xff];
  return concat(Uint8Array.of(tag, ...length), body);
}
const sequence = (...parts) => tlv(0x30, ...parts);
const set = (...parts) => tlv(0x31, ...parts);
const utf8 = (text) => tlv(0x0c, encoder.encode(text));
const octets = (bytes) => tlv(0x04, bytes);
const bitString = (bytes) => tlv(0x03, Uint8Array.of(0), bytes);
const boolTrue = () => tlv(0x01, Uint8Array.of(0xff));

/** A non-negative integer from big-endian bytes: no extra leading zeros, and never read as negative. */
function integer(bytes) {
  let at = 0;
  while (at < bytes.length - 1 && bytes[at] === 0) at++;
  const body = bytes.subarray(at);
  return tlv(0x02, body[0] & 0x80 ? concat(Uint8Array.of(0), body) : body);
}

function oid(dotted) {
  const [first, second, ...rest] = dotted.split('.').map(Number);
  const bytes = [first * 40 + second];
  for (const part of rest) {
    const chunk = [part & 0x7f];
    for (let v = Math.floor(part / 128); v > 0; v = Math.floor(v / 128)) chunk.unshift((v & 0x7f) | 0x80);
    bytes.push(...chunk);
  }
  return tlv(0x06, Uint8Array.from(bytes));
}

/** Unix seconds as a UTCTime (`YYMMDDHHMMSSZ`). */
function utcTime(seconds) {
  const iso = new Date(seconds * 1000).toISOString(); // 2026-12-02T16:17:00.000Z
  return tlv(0x17, encoder.encode(iso.slice(2, 19).replace(/[-:T]/g, '') + 'Z'));
}

const name = (commonName) => sequence(set(sequence(oid('2.5.4.3'), utf8(commonName))));
const extension = (id, value, critical = false) => sequence(oid(id), ...(critical ? [boolTrue()] : []), octets(value));
const base64 = (bytes) => btoa(String.fromCharCode(...bytes));
const base64Url = (bytes) => base64(bytes).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

const newKey = (namedCurve) => crypto.subtle.generateKey({ name: 'ECDSA', namedCurve }, true, ['sign', 'verify']);

/** Web Crypto signs as fixed-width `r || s`. X.509 wants the two numbers as DER integers. */
async function derSignature(privateKey, hash, data) {
  const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash }, privateKey, data));
  const half = raw.length / 2;
  return sequence(integer(raw.subarray(0, half)), integer(raw.subarray(half)));
}

let serial = 1;

async function certificate({ subject, issuer, subjectKey, issuerKey, hash, notBefore, notAfter, extensions }) {
  const algorithm = sequence(oid(ECDSA_WITH[hash]));
  const tbs = sequence(
    tlv(0xa0, tlv(0x02, Uint8Array.of(2))), // version 3
    tlv(0x02, Uint8Array.of(serial++)),
    algorithm,
    name(issuer),
    sequence(utcTime(notBefore), utcTime(notAfter)),
    name(subject),
    new Uint8Array(await crypto.subtle.exportKey('spki', subjectKey.publicKey)),
    tlv(0xa3, sequence(...extensions)),
  );
  return sequence(tbs, algorithm, bitString(await derSignature(issuerKey.privateKey, hash, tbs)));
}

/**
 * Makes a root, an intermediate and a leaf shaped like Apple's (P-384, P-384, P-256), and signs JWS with the leaf.
 * @param {{ now: number, notBefore?: number, notAfter?: number, leafMarker?: boolean, intermediateMarker?: boolean }} options
 *   `now` in unix seconds. The certificates are valid from a day before it to a year after it unless told otherwise.
 */
export async function createTestAppleCa({ now, notBefore = now - 86400, notAfter = now + 365 * 86400, leafMarker = true, intermediateMarker = true }) {
  const [rootKey, intermediateKey, leafKey] = await Promise.all([newKey('P-384'), newKey('P-384'), newKey('P-256')]);
  const ca = extension('2.5.29.19', sequence(boolTrue()), true);
  const marker = (id) => extension(id, tlv(0x05)); // Apple's markers hold a DER NULL
  const dates = { notBefore, notAfter };

  const root = await certificate({
    subject: 'Test Root CA', issuer: 'Test Root CA', subjectKey: rootKey, issuerKey: rootKey, hash: 'SHA-384', ...dates,
    extensions: [ca],
  });
  const intermediate = await certificate({
    subject: 'Test Intermediate CA', issuer: 'Test Root CA', subjectKey: intermediateKey, issuerKey: rootKey, hash: 'SHA-384', ...dates,
    extensions: [ca, ...(intermediateMarker ? [marker(INTERMEDIATE_MARKER_OID)] : [])],
  });
  const leaf = await certificate({
    subject: 'Test Receipt Signing', issuer: 'Test Intermediate CA', subjectKey: leafKey, issuerKey: intermediateKey, hash: 'SHA-384', ...dates,
    extensions: leafMarker ? [marker(LEAF_MARKER_OID)] : [extension('2.5.29.14', octets(Uint8Array.of(1, 2, 3)))],
  });
  const x5c = [leaf, intermediate, root].map(base64);

  /** A compact JWS over `payload`. `header` replaces header fields, so a test can break one. */
  async function sign(payload, header = {}) {
    const head = base64Url(encoder.encode(JSON.stringify({ alg: 'ES256', x5c, ...header })));
    const body = base64Url(encoder.encode(JSON.stringify(payload)));
    const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, leafKey.privateKey, encoder.encode(`${head}.${body}`));
    return `${head}.${body}.${base64Url(new Uint8Array(signature))}`;
  }

  return {
    /** The root certificate (DER). Hand it to the verifier as its trusted root. */
    root,
    x5c,
    sign,
    /** A signed transaction, as StoreKit hands the app. */
    signTransaction: (fields) => sign({ signedDate: now * 1000, ...fields }),
    /** A signed App Store Server Notification (version 2). `transaction` is signed on its own and nested. */
    async signNotification({ transaction, ...fields }) {
      const data = transaction ? { signedTransactionInfo: await sign({ signedDate: now * 1000, ...transaction }) } : {};
      return sign({ version: '2.0', signedDate: now * 1000, data, ...fields });
    },
  };
}
