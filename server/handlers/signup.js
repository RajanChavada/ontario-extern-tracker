// The email list: sign up, confirm by emailed link, unsubscribe. Separate from accounts and from the pass.
import { HttpError, json, readJson } from '../http.js';
import { base64Url, keyedHash, normalizeEmail, tokenHash } from '../domain/auth.js';
import { CONFIRM_LINK_DAYS, consentRecord, isoTime } from '../domain/consent.js';
import { followedHospital } from '../domain/follow.js';
import { contract } from '../contract.js';
import { clientIp, limit, sendMail } from '../steps.js';

/**
 * The token in every unsubscribe link for an address. It is a keyed hash of the address, not a stored
 * random value, so a link in any email ever sent keeps working and a later roundup can build the same link.
 */
export async function manageToken(email, config) {
  return base64Url(await keyedHash(config.authSecret, 'manage:' + email));
}

/**
 * The two unsubscribe links every list email carries: the page a reader clicks, and the URL a mail app
 * POSTs to for one-click unsubscribe (the List-Unsubscribe header). Both take the same token.
 * @param {string} email
 * @param {{ siteUrl: string, authSecret: string }} config
 */
export async function unsubscribeLinks(email, config) {
  const token = await manageToken(email, config);
  return { unsubscribeUrl: `${config.siteUrl}/email/unsubscribe?t=${token}`, oneClickUrl: `${config.siteUrl}/api/unsubscribe?t=${token}` };
}

/**
 * The two statements that take an address off the list. `column` is 'email' or 'manage_token_hash'.
 * Safe to repeat: the first unsubscribe time is kept.
 */
export function unsubscribeStatements(column, value, at) {
  return [
    {
      sql: `UPDATE consent_records SET withdrawn_at = ?2
            WHERE withdrawn_at IS NULL AND email = (SELECT email FROM subscribers WHERE ${column} = ?1)`,
      params: [value, at],
    },
    {
      sql: `UPDATE subscribers SET status = 'unsubscribed', unsubscribed_at = COALESCE(unsubscribed_at, ?2), confirm_token_hash = NULL
            WHERE ${column} = ?1 RETURNING email`,
      params: [value, at],
    },
  ];
}

/**
 * POST /api/signup { email, surface, consentVersion, follow? }. Pressing the button is the consent.
 * Stores a pending subscriber and the consent record, and sends the confirmation link.
 * The reply is the same for every address, including one that is already confirmed.
 * `follow` is a feed hospital id, read only while FOLLOW_HOSPITAL is on. Like the consent record, it is stored
 * only with a pending signup, so nobody can add a follow to an address that is already confirmed.
 */
export async function signup(request, config, ports) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const now = ports.clock.now();
  const confirmToken = base64Url(ports.random.bytes(32));
  const confirmHash = await tokenHash(confirmToken);
  const record = email && consentRecord({ id: confirmHash, email, surface: body.surface, consentVersion: body.consentVersion, at: now, daily: config.roundupDaily });
  const follow = config.followHospital ? followedHospital(body.follow) : null;
  if (!record || follow === undefined) throw new HttpError(400, 'bad_request');
  const daily = record.textVersion === contract.email.consentVersionDaily;
  await limit(config, ports, 'signup-ip', clientIp(request), 10, 3600);
  await limit(config, ports, 'signup-email', email, 3, 3600);

  const unsubscribeToken = await manageToken(email, config);
  // A confirmed address is left alone. The consent record is written only when the subscriber row was.
  const results = await ports.store.batch([
    {
      sql: `INSERT INTO subscribers (email, status, confirm_token_hash, manage_token_hash, created_at)
            VALUES (?1, 'pending', ?2, ?3, ?4)
            ON CONFLICT (email) DO UPDATE SET
              status = 'pending', confirm_token_hash = excluded.confirm_token_hash,
              manage_token_hash = excluded.manage_token_hash, confirmed_at = NULL, unsubscribed_at = NULL
            WHERE subscribers.status <> 'confirmed'
            RETURNING email`,
      params: [email, confirmHash, await tokenHash(unsubscribeToken), record.grantedAt],
    },
    {
      sql: `INSERT INTO consent_records (id, email, kind, text_version, text_shown, surface, granted_at)
            SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
            WHERE EXISTS (SELECT 1 FROM subscribers WHERE email = ?2 AND confirm_token_hash = ?1)`,
      params: [record.id, record.email, record.kind, record.textVersion, record.textShown, record.surface, record.grantedAt],
    },
    ...(follow ? [{
      sql: `INSERT INTO follows (email, hospital_id, created_at)
            SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM subscribers WHERE email = ?1 AND confirm_token_hash = ?4)
            ON CONFLICT DO NOTHING`,
      params: [email, follow, record.grantedAt, confirmHash],
    }] : []),
  ]);
  if (results[0].length > 0) {
    await sendMail(ports, {
      to: email,
      template: 'confirm-signup',
      data: { confirmUrl: `${config.siteUrl}/email/confirmed?t=${confirmToken}`, ...await unsubscribeLinks(email, config), ...(daily && { daily }) },
    });
  }
  return json(200, { ok: true });
}

/**
 * POST /api/signup/confirm { token }. Only the emailed token confirms, within CONFIRM_LINK_DAYS of the signup.
 * Opening the same link again after confirming is fine. The first confirm sends one short welcome email.
 */
export async function confirmSignup(request, config, ports) {
  const body = await readJson(request);
  if (typeof body.token !== 'string' || body.token === '') throw new HttpError(400, 'invalid_token');
  const hash = await tokenHash(body.token);
  const now = ports.clock.now();
  const at = isoTime(now);
  const oldest = isoTime(now - CONFIRM_LINK_DAYS * 86400);
  const results = await ports.store.batch([
    {
      sql: `UPDATE consent_records SET confirmed_at = ?2
            WHERE id = ?1 AND confirmed_at IS NULL AND withdrawn_at IS NULL AND granted_at > ?3
              AND EXISTS (SELECT 1 FROM subscribers WHERE confirm_token_hash = ?1 AND status = 'pending')
            RETURNING text_version`,
      params: [hash, at, oldest],
    },
    {
      sql: `UPDATE subscribers SET status = 'confirmed', confirmed_at = COALESCE(confirmed_at, ?2)
            WHERE confirm_token_hash = ?1
              AND (status = 'confirmed' OR (status = 'pending' AND EXISTS (SELECT 1 FROM consent_records WHERE id = ?1 AND granted_at > ?3)))
            RETURNING email`,
      params: [hash, at, oldest],
    },
  ]);
  if (results[1].length === 0) throw new HttpError(400, 'invalid_token');
  const email = results[1][0].email;
  // Only the first confirm changed the consent record. A welcome that cannot be sent is logged, and the confirm stands.
  if (results[0].length > 0) {
    const daily = config.roundupDaily && results[0][0].text_version === contract.email.consentVersionDaily;
    await sendMail(ports, { to: email, template: 'welcome', data: { trackerUrl: config.siteUrl, ...await unsubscribeLinks(email, config), ...(daily && { daily }) } })
      .catch(() => {});
  }
  return json(200, { ok: true, email });
}

/**
 * POST /api/unsubscribe, token in `?t=` or in the JSON body. No sign-in. Safe to repeat.
 * The `?t=` form takes any body, so a mail app's one-click unsubscribe post works.
 */
export async function unsubscribe(request, config, ports) {
  const token = new URL(request.url).searchParams.get('t') ?? (await readJson(request)).token;
  if (typeof token !== 'string' || token === '') throw new HttpError(400, 'invalid_token');
  const at = isoTime(ports.clock.now());
  const results = await ports.store.batch(unsubscribeStatements('manage_token_hash', await tokenHash(token), at));
  if (results[1].length === 0) throw new HttpError(400, 'invalid_token');
  return json(200, { ok: true });
}
