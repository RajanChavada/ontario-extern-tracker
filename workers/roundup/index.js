// The weekly roundup, as its own Cloudflare Worker: Pages Functions cannot have Cron Triggers.
// Each firing loads the public postings feed, picks the open postings that no earlier roundup announced, and mails
// them to every confirmed subscriber. Safe to fire twice: the run is keyed by its week, and each recipient is
// claimed in the database before the send. Logs counts only, never an address. Setup: docs/EMAIL-SETUP.md.
// ROUNDUP_DAILY=1 (audit F59): a run a day for readers who agreed to daily alerts, and the Tuesday run for the rest.
// FOLLOW_HOSPITAL=1 (audit F60): each reader's followed hospitals come first, and the subject names them.
// Only web-standard APIs here, as in functions/: never import sqliteStore.js or a Node built-in.
import { contract } from '../../server/contract.js';
import { isoTime } from '../../server/domain/consent.js';
import { unsubscribeLinks } from '../../server/handlers/signup.js';
import { d1Store } from '../../server/ports/d1Store.js';
import { MailerError, createMailer, mailStatus } from '../../server/ports/mailer.js';

const CHUNK = 10;      // recipients claimed per database write
const GAP_MS = 600;    // pause between sends, to stay under the provider's per-second limit
const TRIES = 3;       // a send that hits a rate limit, a server error or the network is tried this often, with backoff

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** The run key for unix seconds `now`: the Monday (UTC) of its week, as YYYY-MM-DD. */
export function weekOf(now) {
  const day = new Date(now * 1000);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

/** The run key of a daily run for unix seconds `now`: 'day-' and the UTC date. */
export const dayOf = (now) => `day-${isoTime(now).slice(0, 10)}`;

/**
 * The postings to announce: open ones whose id no earlier run announced. Closed and unconfirmed postings are left
 * out. Each keeps its feed type, so the email labels a talent pool as a talent pool.
 * @param {{ hospitals?: Array<{ id: string, name: string }>, postings: any[] }} feed  /feed/v1/postings.json
 * @param {Set<string>} announced
 * @param {{ hospitalIds?: boolean }} [options]  `hospitalIds` keeps each posting's feed hospital id, for followers
 */
export function newPostings(feed, announced, { hospitalIds = false } = {}) {
  const names = new Map((feed.hospitals ?? []).map((h) => [h.id, h.name]));
  return feed.postings
    .filter((p) => p.status === 'open' && !announced.has(p.id))
    .map((p) => ({
      id: p.id, hospital: names.get(p.hospital_id) ?? p.hospital_id, title: p.title, type: p.type, closesOn: p.closes_on ?? null, url: p.url,
      ...(hospitalIds && { hospitalId: p.hospital_id }),
    }));
}

/**
 * One reader's postings: those from hospitals they follow first, and `followed` naming those hospitals.
 * @param {Array<{ hospital: string, hospitalId?: string }>} postings
 * @param {Set<string>} [follows]  feed hospital ids
 */
export function followedFirst(postings, follows = new Set()) {
  const first = postings.filter((p) => follows.has(p.hospitalId));
  if (first.length === 0) return { postings };
  return { postings: [...first, ...postings.filter((p) => !follows.has(p.hospitalId))], followed: [...new Set(first.map((p) => p.hospital))] };
}

async function loadFeed(fetch, siteUrl) {
  const response = await fetch(`${siteUrl}/feed/v1/postings.json`, { headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`roundup: the feed answered ${response.status}`);
  const feed = await response.json();
  if (!Array.isArray(feed?.postings)) throw new Error('roundup: the feed has no postings list');
  return feed;
}

const retryable = (err) => err instanceof MailerError && (err.status === 429 || err.status >= 500 || err.code === 'provider_unreachable');
// A 4xx about this one message (a bad address, say). 401, 403 and 429 are about the account, so they stop the run.
const recipientProblem = (err) => err instanceof MailerError && err.status >= 400 && err.status < 500 && ![401, 403, 429].includes(err.status);

async function sendWithRetry(mailer, message, sleep) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await mailer.send(message);
    } catch (err) {
      if (attempt >= TRIES || !retryable(err)) throw err;
      await sleep(1000 * 2 ** attempt); // 2 s, then 4 s. The same message keeps its idempotency key, so a retry never doubles.
    }
  }
}

const SELECT_RUN = 'SELECT status, postings_json FROM roundup_runs WHERE run_key = ?1';
// What earlier runs announced. A weekly run counts weekly runs only, so a weekly reader still gets what a daily run
// sent to daily readers. A daily run counts every run.
const ANNOUNCED = {
  weekly: "SELECT postings_json FROM roundup_runs WHERE status <> 'skipped' AND run_key NOT LIKE 'day-%'",
  daily: "SELECT postings_json FROM roundup_runs WHERE status <> 'skipped'",
};
// Who a run mails. The consent version of the signup that confirmed a reader sets their cadence. The version is our
// own contract constant, not input, so it is written into the SQL.
const DAILY_READER = `confirm_token_hash IN (SELECT id FROM consent_records WHERE text_version = '${contract.email.consentVersionDaily}')`;
const READERS = { everyone: '', daily: `AND ${DAILY_READER}`, weekly: `AND NOT ${DAILY_READER}` };
// Claims up to ?3 confirmed readers this run has not mailed. Unconfirmed and unsubscribed addresses never match.
const claim = (readers) => `INSERT INTO roundup_sends (run_key, email, status, updated_at)
  SELECT ?1, email, 'sending', ?2 FROM subscribers
  WHERE status = 'confirmed' ${readers} AND email NOT IN (SELECT email FROM roundup_sends WHERE run_key = ?1)
  ORDER BY email LIMIT ?3
  ON CONFLICT DO NOTHING RETURNING email`;
// The hospitals followed by the readers this run has claimed and not finished.
const FOLLOWS = `SELECT f.email, f.hospital_id FROM follows f JOIN roundup_sends s ON s.email = f.email
  WHERE s.run_key = ?1 AND s.status = 'sending'`;

/**
 * One firing. Returns counts only.
 * @param {{ store: import('../../server/types.js').Store, mailer: import('../../server/types.js').Mailer, fetch: typeof fetch,
 *   now: number, siteUrl: string, authSecret: string, maxSends: number, dryRun?: boolean, sleep?: (ms: number) => Promise<void> }} options
 *   `maxSends` caps sends per firing (Workers limit outside requests per run); a later firing the same morning finishes the run.
 *   `cadence` (ROUNDUP_DAILY): 'daily' is today's run for daily readers, 'weekly' the week's run for everyone else.
 *   Without it, the week's run for every reader. `follow` (FOLLOW_HOSPITAL) puts each reader's followed hospitals first.
 * @param {{ cadence?: 'daily'|'weekly', follow?: boolean }} flags
 */
export async function runRoundup({ store, mailer, fetch, now, siteUrl, authSecret, maxSends, dryRun = false, sleep = wait, cadence, follow = false }) {
  const runKey = cadence === 'daily' ? dayOf(now) : weekOf(now);
  const readers = READERS[cadence ?? 'everyone'];
  const at = isoTime(now);
  let run = await store.first(SELECT_RUN, runKey);
  if (run && run.status !== 'sending') return { runKey, status: run.status, sent: 0, failed: 0 };

  let postings = run ? JSON.parse(run.postings_json) : null;
  if (!run) {
    const announced = (await store.all(ANNOUNCED[cadence === 'daily' ? 'daily' : 'weekly']))
      .flatMap((r) => JSON.parse(r.postings_json).map((p) => p.id));
    postings = newPostings(await loadFeed(fetch, siteUrl), new Set(announced), { hospitalIds: follow });
  }
  if (dryRun) {
    const { n } = await store.first(`SELECT COUNT(*) AS n FROM subscribers WHERE status = 'confirmed' ${readers}`);
    return { runKey, status: 'dry-run', postings: postings.length, recipients: n, sent: 0, failed: 0 };
  }
  if (!run) {
    await store.batch([{
      sql: `INSERT INTO roundup_runs (run_key, status, postings_json, started_at, finished_at)
            VALUES (?1, ?2, ?3, ?4, CASE WHEN ?2 = 'skipped' THEN ?4 END) ON CONFLICT (run_key) DO NOTHING`,
      params: [runKey, postings.length > 0 ? 'sending' : 'skipped', JSON.stringify(postings), at],
    }]);
    // Another firing may have started this week's run first. Its list wins.
    run = await store.first(SELECT_RUN, runKey);
    if (run.status !== 'sending') return { runKey, status: run.status, sent: 0, failed: 0 };
    postings = JSON.parse(run.postings_json);
  }

  const config = { siteUrl, authSecret };
  let sent = 0;
  let failed = 0;
  let stopped = null;
  while (!stopped && sent + failed < maxSends) {
    const [claimed] = await store.batch([{ sql: claim(readers), params: [runKey, at, Math.min(CHUNK, maxSends - sent - failed)] }]);
    if (claimed.length === 0) {
      await store.batch([{ sql: "UPDATE roundup_runs SET status = 'done', finished_at = ?2 WHERE run_key = ?1 AND status = 'sending'", params: [runKey, at] }]);
      return { runKey, status: 'done', sent, failed };
    }
    const follows = new Map();
    if (follow) for (const r of await store.all(FOLLOWS, runKey)) follows.set(r.email, (follows.get(r.email) ?? new Set()).add(r.hospital_id));
    const outcomes = [];
    for (const { email } of claimed) {
      if (stopped) {
        outcomes.push([email, null]);
        continue;
      }
      if (sent + failed > 0) await sleep(GAP_MS);
      try {
        const mine = follow ? followedFirst(postings, follows.get(email)) : { postings };
        await sendWithRetry(mailer, { to: email, template: 'roundup', data: { ...mine, ...await unsubscribeLinks(email, config) } }, sleep);
        outcomes.push([email, 'sent']);
        sent++;
      } catch (err) {
        if (recipientProblem(err)) {
          outcomes.push([email, 'failed']);
          failed++;
        } else {
          outcomes.push([email, null]);
          stopped = err instanceof MailerError ? err.message : err?.name ?? 'Error';
        }
      }
    }
    // Sent and failed are written down. A recipient not reached is released, so a later firing tries again.
    // ponytail: a crash before this write leaves up to CHUNK claims at 'sending', and those people miss this week.
    await store.batch(outcomes.map(([email, status]) => (status
      ? { sql: 'UPDATE roundup_sends SET status = ?3, updated_at = ?4 WHERE run_key = ?1 AND email = ?2', params: [runKey, email, status, at] }
      : { sql: 'DELETE FROM roundup_sends WHERE run_key = ?1 AND email = ?2', params: [runKey, email] })));
  }
  return { runKey, status: stopped ? 'stopped' : 'sending', stopped, sent, failed };
}

/**
 * A firing with ROUNDUP_DAILY on: today's run for daily readers, then on Tuesdays (UTC) the week's run for everyone
 * else, so a reader who agreed to a weekly email keeps getting one a week. One result per run.
 * @param {Parameters<typeof runRoundup>[0]} options
 */
export async function runAlerts(options) {
  const day = await runRoundup({ ...options, cadence: 'daily' });
  if (new Date(options.now * 1000).getUTCDay() !== 2) return [day];
  return [day, await runRoundup({ ...options, cadence: 'weekly', maxSends: options.maxSends - day.sent - day.failed })];
}

/** The cron entry point. Refuses to send, loudly, when the mailer or the CASL mailing address is not set up. */
export async function scheduled(controller, env) {
  const status = mailStatus(env);
  console.log(status.line);
  const dryRun = env.ROUNDUP_DRY_RUN === '1';
  let siteUrl = '';
  try {
    siteUrl = new URL(String(env.SITE_URL)).origin;
  } catch {
    // refused below
  }
  const authSecret = typeof env.AUTH_SECRET === 'string' ? env.AUTH_SECRET.trim() : '';
  if (!siteUrl || siteUrl === 'null' || authSecret.length < 32) throw new Error('roundup not run: SITE_URL or AUTH_SECRET is not set');
  if (!dryRun && !status.configured) throw new Error('roundup not run: no mail provider key (RESEND_API_KEY) is set');
  if (!dryRun && !status.addressSet) throw new Error('roundup not run: MAILING_ADDRESS is not set or is still the placeholder (CASL)');

  const fetcher = (input, init) => fetch(input, init);
  const options = {
    store: d1Store(env.DB),
    mailer: createMailer(env, { fetch: fetcher }),
    fetch: fetcher,
    now: Math.floor(controller.scheduledTime / 1000),
    siteUrl,
    authSecret,
    maxSends: Number(env.ROUNDUP_MAX_SENDS) > 0 ? Number(env.ROUNDUP_MAX_SENDS) : 40,
    dryRun,
    follow: env.FOLLOW_HOSPITAL === '1',
  };
  const results = env.ROUNDUP_DAILY === '1' ? await runAlerts(options) : [await runRoundup(options)];
  for (const result of results) console.log(`roundup ${Object.entries(result).map(([k, v]) => `${k}=${v}`).join(' ')}`);
}

export default { scheduled };
