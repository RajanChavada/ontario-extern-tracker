// Request and response helpers. Web-standard APIs only.

export const BODY_LIMIT = 16 * 1024;
export const WEBHOOK_BODY_LIMIT = 256 * 1024;
export const SESSION_COOKIE = 'ei_session';

/** An error the router turns into `{ error: code }` with this status. The code is all a caller ever sees. */
export class HttpError extends Error {
  /** @param {number} status @param {string} code @param {Record<string, string>} [headers] */
  constructor(status, code, headers = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

/** A settings problem. The caller still sees only `misconfigured`. The reason is for the log, and never holds a secret. */
export class ConfigError extends HttpError {
  /** @param {string} reason */
  constructor(reason) {
    super(500, 'misconfigured');
    this.name = 'ConfigError';
    this.reason = reason;
  }
}

/** @param {number} status @param {unknown} body @param {Record<string, string>} [headers] */
export function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
}

/** The request body as text. Stops reading and answers 413 once it passes `limit` bytes. */
export async function readText(request, limit = BODY_LIMIT) {
  if (Number(request.headers.get('content-length')) > limit) throw new HttpError(413, 'too_large');
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new HttpError(413, 'too_large');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/** A JSON object body. An empty body reads as `{}`. Anything that is not a JSON object is a 400. */
export async function readJson(request, limit = BODY_LIMIT) {
  const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw new HttpError(415, 'unsupported_media_type');
  const text = await readText(request, limit);
  if (text.trim() === '') return {};
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new HttpError(400, 'bad_request');
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'bad_request');
  return value;
}

/** @returns {string|null} */
export function getCookie(request, name) {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

/** The session token a request carries: `Authorization: Bearer` (the app), else the cookie (the website). */
export function sessionToken(request) {
  const bearer = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '');
  return bearer ? bearer[1] : getCookie(request, SESSION_COOKIE);
}

/** `Set-Cookie` value for the website session. A max age of 0 clears it. */
export function sessionCookie(token, maxAgeSeconds) {
  return `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}`;
}
