// Pure sign-in rules: emails, codes, hashes and rate-limit keys. No store, no clock.

const encoder = new TextEncoder();

export const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

export function fromHex(hex) {
  const bytes = new Uint8Array(hex.length >> 1);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

export function base64Url(bytes) {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** HMAC-SHA256 of `message` with `secret`. This is the "keyed hash" of the design. */
export async function keyedHash(secret, message) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
}

/** Hex SHA-256 of a token. Tokens are long and random, so a plain hash is enough. */
export async function tokenHash(token) {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(token))));
}

/** Trimmed and lower-cased, or null when it is not a usable address. */
export function normalizeEmail(v) {
  if (typeof v !== 'string') return null;
  const email = v.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/** The account id for an email: stable for an address, and not reversible without the secret. */
export async function emailKey(email, secret) {
  return toHex(await keyedHash(secret, 'acct:' + email)).slice(0, 32);
}

/**
 * Six digits from four random bytes with no modulo bias.
 * @returns {string|null} null means "draw four more bytes"
 */
export function codeFromBytes(fourBytes) {
  const n = ((fourBytes[0] << 24) | (fourBytes[1] << 16) | (fourBytes[2] << 8) | fourBytes[3]) >>> 0;
  if (n >= 4294000000) return null; // 4294 * 10^6 is the largest multiple of 10^6 below 2^32
  return String(n % 1000000).padStart(6, '0');
}

/** @returns {Promise<Uint8Array>} */
export function codeHash(emailKey, code, secret) {
  return keyedHash(secret, 'code:' + emailKey + ':' + code);
}

/** Compares two byte arrays without stopping at the first difference. */
export function timingSafeEqual(a, b) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

/** IPv4 as is, IPv6 cut to its /64 (one home or phone), anything else 'unknown'. */
export function ipBucket(ip) {
  if (typeof ip !== 'string') return 'unknown';
  const v = ip.trim().toLowerCase();
  const v4 = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/.exec(v);
  if (v4) return v4[1];
  if (!/^[0-9a-f:]+$/.test(v) || !v.includes(':')) return 'unknown';
  const [head, tail = ''] = v.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const fill = v.includes('::') ? Math.max(0, 8 - left.length - right.length) : 0;
  const groups = [...left, ...Array(fill).fill('0'), ...right];
  if (groups.length !== 8) return 'unknown';
  return groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':') + '::/64';
}

/** A rate-limit key. The subject (an email, an IP, an id) is only ever stored inside this keyed hash. */
export async function rateKey(scope, subject, secret) {
  return toHex(await keyedHash(secret, 'rl:' + scope + ':' + subject));
}
