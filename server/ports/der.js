// A small DER reader: just enough of X.509 to check an Apple certificate chain with Web Crypto.
// Every function throws on input it does not understand. The verifier turns any throw into "not verified".

const TAG = { INTEGER: 0x02, BIT_STRING: 0x03, OID: 0x06, UTC_TIME: 0x17, GENERALIZED_TIME: 0x18, SEQUENCE: 0x30, EXTENSIONS: 0xa3 };

const OID_EC_PUBLIC_KEY = '1.2.840.10045.2.1';
const CURVES = { '1.2.840.10045.3.1.7': 'P-256', '1.3.132.0.34': 'P-384' };
const SIGNATURE_HASHES = { '1.2.840.10045.4.3.2': 'SHA-256', '1.2.840.10045.4.3.3': 'SHA-384' };
const COORDINATE_BYTES = { 'P-256': 32, 'P-384': 48 };

/**
 * One element: its tag and where its content starts and ends.
 * @returns {{ tag: number, start: number, content: number, end: number }}
 */
function read(bytes, offset, expectedTag) {
  if (offset + 2 > bytes.length) throw new Error('der: truncated');
  const tag = bytes[offset];
  if ((tag & 0x1f) === 0x1f) throw new Error('der: long tag');
  let length = bytes[offset + 1];
  let content = offset + 2;
  if (length & 0x80) {
    const count = length & 0x7f;
    if (count === 0 || count > 3 || content + count > bytes.length) throw new Error('der: bad length');
    length = 0;
    for (let i = 0; i < count; i++) length = length * 256 + bytes[content++];
  }
  const end = content + length;
  if (end > bytes.length) throw new Error('der: truncated');
  if (expectedTag !== undefined && tag !== expectedTag) throw new Error('der: unexpected tag');
  return { tag, start: offset, content, end };
}

/** The elements inside a constructed element. */
function children(bytes, node) {
  const out = [];
  for (let at = node.content; at < node.end;) {
    const child = read(bytes, at);
    out.push(child);
    at = child.end;
  }
  return out;
}

const contentOf = (bytes, node) => bytes.subarray(node.content, node.end);

/** An object identifier as dotted text. */
function oidText(bytes, node) {
  if (node.tag !== TAG.OID || node.end === node.content) throw new Error('der: not an object identifier');
  const parts = [];
  let value = 0;
  for (const byte of contentOf(bytes, node)) {
    value = value * 128 + (byte & 0x7f);
    if (byte & 0x80) continue;
    if (parts.length === 0) {
      const first = Math.min(2, Math.floor(value / 40));
      parts.push(first, value - first * 40);
    } else {
      parts.push(value);
    }
    value = 0;
  }
  return parts.join('.');
}

/** UTCTime or GeneralizedTime as unix seconds. Only the plain `...Z` form that X.509 allows. */
function timeSeconds(bytes, node) {
  const text = String.fromCharCode(...contentOf(bytes, node));
  const match = node.tag === TAG.UTC_TIME
    ? /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(text)
    : node.tag === TAG.GENERALIZED_TIME ? /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(text) : null;
  if (!match) throw new Error('der: bad time');
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
  // A two-digit year below 50 is 20xx (RFC 5280).
  const fullYear = node.tag === TAG.UTC_TIME ? year + (year < 50 ? 2000 : 1900) : year;
  return Date.UTC(fullYear, month - 1, day, hour, minute, second) / 1000;
}

/**
 * The parts of a certificate the chain check reads.
 * @param {Uint8Array} der
 * @returns {{ tbs: Uint8Array, signatureHash: 'SHA-256'|'SHA-384', signature: Uint8Array, notBefore: number,
 *   notAfter: number, spki: Uint8Array, curve: 'P-256'|'P-384', extensionOids: Set<string> }}
 */
export function parseCertificate(der) {
  const certificate = read(der, 0, TAG.SEQUENCE);
  if (certificate.end !== der.length) throw new Error('der: bytes after the certificate');
  const [tbs, algorithm, signature] = children(der, certificate);
  if (!tbs || !algorithm || !signature || tbs.tag !== TAG.SEQUENCE || signature.tag !== TAG.BIT_STRING) {
    throw new Error('der: not a certificate');
  }
  const signatureHash = SIGNATURE_HASHES[oidText(der, children(der, algorithm)[0])];
  if (!signatureHash) throw new Error('der: unsupported signature algorithm');
  // A bit string starts with a count of unused bits. A signature has none.
  if (der[signature.content] !== 0) throw new Error('der: bad signature bits');

  const fields = children(der, tbs);
  // version [0] is present on every v3 certificate. Then: serial, algorithm, issuer, validity, subject, key.
  const first = fields[0]?.tag === 0xa0 ? 1 : 0;
  const validity = fields[first + 3];
  const spki = fields[first + 5];
  if (!validity || !spki || validity.tag !== TAG.SEQUENCE || spki.tag !== TAG.SEQUENCE) throw new Error('der: not a certificate');
  const [notBefore, notAfter] = children(der, validity);

  const [keyAlgorithm] = children(der, spki);
  const [keyType, curveOid] = children(der, keyAlgorithm);
  const curve = oidText(der, keyType) === OID_EC_PUBLIC_KEY ? CURVES[oidText(der, curveOid)] : undefined;
  if (!curve) throw new Error('der: unsupported key');

  const extensionOids = new Set();
  const extensions = fields.slice(first + 6).find((f) => f.tag === TAG.EXTENSIONS);
  if (extensions) {
    for (const extension of children(der, read(der, extensions.content, TAG.SEQUENCE))) {
      extensionOids.add(oidText(der, children(der, extension)[0]));
    }
  }

  return {
    tbs: der.subarray(tbs.start, tbs.end),
    signatureHash,
    signature: der.subarray(signature.content + 1, signature.end),
    notBefore: timeSeconds(der, notBefore),
    notAfter: timeSeconds(der, notAfter),
    spki: der.subarray(spki.start, spki.end),
    curve,
    extensionOids,
  };
}

/**
 * An ECDSA signature as X.509 writes it (two DER integers) turned into the fixed-width `r || s` Web Crypto reads.
 * @param {Uint8Array} der
 * @param {'P-256'|'P-384'} curve  the curve of the key that signed
 */
export function ecdsaSignatureToRaw(der, curve) {
  const size = COORDINATE_BYTES[curve];
  const sequence = read(der, 0, TAG.SEQUENCE);
  const integers = children(der, sequence);
  if (sequence.end !== der.length || integers.length !== 2) throw new Error('der: bad signature');
  const raw = new Uint8Array(size * 2);
  integers.forEach((node, i) => {
    if (node.tag !== TAG.INTEGER) throw new Error('der: bad signature');
    let value = contentOf(der, node);
    while (value.length > 1 && value[0] === 0) value = value.subarray(1);
    if (value.length > size) throw new Error('der: signature too long');
    raw.set(value, size * (i + 1) - value.length);
  });
  return raw;
}
