// Checks that a JWS really comes from Apple, with Web Crypto only (decision D-018).
// The JWS header carries three certificates: leaf, intermediate, root. The root must be the pinned one,
// each certificate must be signed by the next, all must be in date, and the leaf key must have signed the JWS.
// No online revocation check. Whether the transaction is for our app and product is the caller's rule (appleProblem).
import { ecdsaSignatureToRaw, parseCertificate } from './der.js';

// Apple's markers: the leaf is an App Store receipt signer, the intermediate is a Worldwide Developer Relations CA.
const LEAF_MARKER_OID = '1.2.840.113635.100.6.11.1';
const INTERMEDIATE_MARKER_OID = '1.2.840.113635.100.6.2.1';

const TX_TEXT_FIELDS = ['bundleId', 'productId', 'originalTransactionId', 'transactionId', 'environment'];
const TX_NUMBER_FIELDS = ['revocationDate', 'signedDate'];

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const fromBase64Url = (text) => fromBase64(text.replaceAll('-', '+').replaceAll('_', '/'));
const sameBytes = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);

const importKey = (certificate) =>
  crypto.subtle.importKey('spki', certificate.spki, { name: 'ECDSA', namedCurve: certificate.curve }, false, ['verify']);

/** True when `issuer`'s key signed `certificate`. */
async function signedBy(certificate, issuer) {
  return crypto.subtle.verify(
    { name: 'ECDSA', hash: certificate.signatureHash },
    await importKey(issuer),
    ecdsaSignatureToRaw(certificate.signature, issuer.curve),
    certificate.tbs,
  );
}

/** Copies the named fields and refuses a payload where one has the wrong type. */
function pick(payload, textFields, numberFields) {
  const out = {};
  for (const name of [...textFields, ...numberFields]) {
    const value = payload[name];
    if (value == null) continue;
    const ok = textFields.includes(name) ? typeof value === 'string' : Number.isFinite(value);
    if (!ok) throw new Error('apple: bad field');
    out[name] = value;
  }
  return out;
}

/**
 * @param {{ root: Uint8Array, clock: import('../types.js').Clock }} options  `root` is the one trusted root
 *   certificate (DER). Production passes APPLE_ROOT_CA_G3. Tests pass a throwaway root made at test time.
 * @returns {import('../types.js').AppleVerifier}
 */
export function createAppleVerifier({ root, clock }) {
  /** The payload of a JWS that Apple signed. Throws on anything else. */
  async function verifiedPayload(jws) {
    const parts = typeof jws === 'string' ? jws.split('.') : [];
    if (parts.length !== 3) throw new Error('apple: not a JWS');
    const header = JSON.parse(decoder.decode(fromBase64Url(parts[0])));
    if (header?.alg !== 'ES256' || !Array.isArray(header.x5c) || header.x5c.length !== 3) throw new Error('apple: bad header');

    const chain = header.x5c.map(fromBase64);
    if (!sameBytes(chain[2], root)) throw new Error('apple: untrusted root');
    const [leaf, intermediate, top] = chain.map(parseCertificate);

    const now = clock.now();
    for (const certificate of [leaf, intermediate, top]) {
      if (now < certificate.notBefore || now > certificate.notAfter) throw new Error('apple: certificate out of date');
    }
    if (!leaf.extensionOids.has(LEAF_MARKER_OID) || !intermediate.extensionOids.has(INTERMEDIATE_MARKER_OID)) {
      throw new Error('apple: not an App Store certificate');
    }
    if (!(await signedBy(intermediate, top)) || !(await signedBy(leaf, intermediate))) throw new Error('apple: broken chain');

    // ES256 is ECDSA on P-256 with SHA-256, and a JWS carries the signature as `r || s` already.
    if (leaf.curve !== 'P-256') throw new Error('apple: wrong leaf key');
    const signed = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      await importKey(leaf),
      fromBase64Url(parts[2]),
      encoder.encode(`${parts[0]}.${parts[1]}`),
    );
    if (!signed) throw new Error('apple: bad signature');

    const payload = JSON.parse(decoder.decode(fromBase64Url(parts[1])));
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('apple: bad payload');
    return payload;
  }

  const transaction = async (jws) => pick(await verifiedPayload(jws), TX_TEXT_FIELDS, TX_NUMBER_FIELDS);

  return {
    async verifyTransaction(jws) {
      try {
        return await transaction(jws);
      } catch {
        return null;
      }
    },
    async verifyNotification(signedPayload) {
      try {
        const payload = await verifiedPayload(signedPayload);
        const note = pick(payload, ['notificationType', 'subtype', 'notificationUUID'], ['signedDate']);
        if (!note.notificationType || !note.notificationUUID) throw new Error('apple: not a notification');
        // The transaction inside is signed on its own, so it is verified on its own.
        const nested = payload.data?.signedTransactionInfo;
        return { ...note, transaction: nested == null ? null : await transaction(nested) };
      } catch {
        return null;
      }
    },
  };
}
