// Email templates, the mailers, and createMailer, which picks one from the environment.
// Every message ends with who sent it, why, how to reach us and the postal address.
// Production sends through Resend over fetch. Tests and the dev server use the fake mailer, which sends nothing.
import { contract } from '../contract.js';
import { readMailEnv } from '../env.js';
import { tokenHash } from '../domain/auth.js';
import { CONFIRM_LINK_DAYS } from '../domain/consent.js';

const { brand, address, email: list, auth, feed } = contract;

/** List mail (CASL marketing): needs an unsubscribe link, the one-click headers and a real postal address. */
export const LIST_TEMPLATES = ['confirm-signup', 'welcome', 'roundup'];

/** A send that did not happen. `code` says why, `status` is the provider's HTTP status. Never holds an address, a key or a reply body. */
export class MailerError extends Error {
  /** @param {string} code @param {number} [status] */
  constructor(code, status) {
    super(status ? `${code} ${status}` : code);
    this.name = 'MailerError';
    this.code = code;
    this.status = status;
  }
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function need(data, ...names) {
  for (const name of names) {
    if (data?.[name] == null || data[name] === '') throw new Error(`mailer: template needs "${name}"`);
  }
}

/** True when `value` is a postal address someone typed in, not empty and not the contract's placeholder. */
export const hasMailingAddress = (value) => typeof value === 'string' && value.trim() !== '' && value.trim() !== address.postal;

/** One roundup line. The type label comes from the feed, so a talent pool never reads as a vacancy. */
function postingLine(p) {
  const type = p.type === 'talent_pool' ? `${feed.labels.types.talent_pool}, not a posted vacancy`
    : feed.labels.types[p.type] ?? feed.labels.types.unstated;
  return `${type}. ${p.hospital}: ${p.title}. ${p.closesOn ? `Closing date ${p.closesOn}` : 'No closing date listed'}`;
}

// Each template returns its subject, its paragraphs, an optional link, extra lines and the reason the reader is getting it.
const TEMPLATES = {
  'confirm-signup'(data) {
    need(data, 'confirmUrl');
    return {
      subject: `Confirm your email for ${brand.name}`,
      paragraphs: ['Confirm your email to get new extern postings.', data.daily ? list.consentTextDaily : list.consentText],
      link: { label: 'Confirm my email', url: data.confirmUrl },
      after: [`The link works for ${CONFIRM_LINK_DAYS} days. We will not email you anything else until you confirm.`],
      purpose: `You are getting this because this address was entered on ${brand.site} to get the roundup of new postings. If that was not you, ignore this email and you will not hear from us again.`,
    };
  },
  'sign-in-code'(data) {
    need(data, 'code');
    return {
      subject: `Your ${brand.name} code is ${data.code}`,
      paragraphs: [
        `Your sign-in code is ${data.code}`,
        `It works once and expires in ${auth.codeTtlSeconds / 60} minutes. If you did not ask for it, ignore this email.`,
      ],
      purpose: `You are getting this because someone asked to sign in to ${brand.name} with this address. This is not a marketing email.`,
    };
  },
  welcome(data) {
    need(data, 'trackerUrl');
    return {
      subject: `You're on the ${brand.name} roundup`,
      paragraphs: [
        'Thanks for confirming. Here is what to expect.',
        data.daily
          ? 'On a day we find new extern postings, one email with them. At most one email a day. When nothing new is posted, we send nothing.'
          : 'About once a week in hiring season, one email with the extern postings that are new since the last one. When nothing new is posted, we send nothing.',
        "Each posting links to our page for it, and from there to the hospital. The hospital's page is the final word, so always confirm dates there.",
        'To stop, use the unsubscribe link at the bottom of any email. One click, no login.',
      ],
      link: { label: 'See every posting on the free tracker', url: data.trackerUrl },
      purpose: `You are getting this because you confirmed this address for the ${brand.name} roundup of new postings.`,
    };
  },
  roundup(data) {
    need(data, 'postings');
    const pools = data.postings.some((p) => p.type === 'talent_pool');
    return {
      // `followed`: the hospitals this reader follows that are in this email (FOLLOW_HOSPITAL). Their postings come first.
      subject: data.followed?.length ? `New extern postings at ${data.followed.join(', ')} (${data.postings.length})` : `New extern postings (${data.postings.length})`,
      paragraphs: [`New postings since the last roundup.${data.followed?.length ? ' Hospitals you follow come first.' : ''} Each link opens our page for it, which links to the hospital.`],
      items: data.postings.map((p) => ({ label: postingLine(p), url: p.url })),
      after: [...(pools ? [feed.labels.poolWebNote] : []), "The hospital's page is the final word. Always confirm dates there."],
      purpose: `You are getting this because you signed up for the ${brand.name} roundup of new postings and confirmed this address.`,
    };
  },
};

/**
 * @param {'confirm-signup'|'sign-in-code'|'welcome'|'roundup'} template
 * @param {Record<string, any>} data  list templates also need `unsubscribeUrl` (the page) and `oneClickUrl` (the POST endpoint)
 * @param {{ mailingAddress?: string, requireAddress?: boolean }} [options]
 *   `mailingAddress` goes in the footer; without one the contract's visible placeholder is shown.
 *   `requireAddress` (the production mailers) refuses list mail without a real address: CASL requires one.
 * @returns {import('../types.js').RenderedMail}
 */
export function renderMail(template, data, { mailingAddress = '', requireAddress = false } = {}) {
  if (!Object.hasOwn(TEMPLATES, template)) throw new Error(`mailer: unknown template "${template}"`);
  const isList = LIST_TEMPLATES.includes(template);
  if (isList) need(data, 'unsubscribeUrl', 'oneClickUrl');
  if (isList && requireAddress && !hasMailingAddress(mailingAddress)) throw new MailerError('mailing_address_missing');
  const m = TEMPLATES[template](data);
  const links = [...(m.link ? [m.link] : []), ...(m.items ?? [])];
  const footer = [
    `Sent by ${brand.sender} (${brand.site}).`,
    m.purpose,
    `Contact: ${brand.contactEmail}`,
    `Mailing address: ${hasMailingAddress(mailingAddress) ? mailingAddress.trim() : address.postal}`,
    `${brand.independentShort}.`,
  ];
  const unsubscribe = isList ? { label: 'Unsubscribe', url: data.unsubscribeUrl } : null;

  const text = [
    ...m.paragraphs,
    ...links.map((l) => `${l.label}:\n${l.url}`),
    ...(m.after ?? []),
    '--',
    ...footer,
    ...(unsubscribe ? [`Unsubscribe:\n${unsubscribe.url}`] : []),
  ].join('\n\n') + '\n';

  const p = (s) => `<p style="margin:0 0 16px">${escapeHtml(s)}</p>`;
  const small = (s) => `<p style="margin:0 0 8px;font-size:13px;color:#555">${escapeHtml(s)}</p>`;
  const a = (l) => `<p style="margin:0 0 16px"><a href="${escapeHtml(l.url)}" style="color:#0b57d0">${escapeHtml(l.label)}</a></p>`;
  const html = [
    '<!doctype html>',
    `<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(m.subject)}</title></head>`,
    '<body style="margin:0;padding:16px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;font-size:16px;line-height:1.5;color:#111">',
    '<div style="max-width:560px;margin:0 auto">',
    ...m.paragraphs.map(p),
    ...links.map(a),
    ...(m.after ?? []).map(p),
    '<hr style="border:0;border-top:1px solid #ddd;margin:24px 0 16px">',
    ...footer.map(small),
    ...(unsubscribe ? [a(unsubscribe)] : []),
    '</div></body></html>',
  ].join('\n');

  const headers = isList ? { 'List-Unsubscribe': `<${data.oneClickUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : {};
  return { subject: m.subject, text, html, headers };
}

/**
 * A mailer that sends nothing. It renders each message and keeps it in `messages` for tests and the dev server.
 * @param {{ mailingAddress?: string }} [options]
 * @returns {import('../types.js').Mailer & { messages: Array<import('../types.js').MailMessage & import('../types.js').RenderedMail> }}
 */
export function createFakeMailer({ mailingAddress } = {}) {
  const messages = [];
  return {
    messages,
    async send({ to, template, data }) {
      messages.push({ to, template, data, ...renderMail(template, data, { mailingAddress }) });
    },
  };
}

/** The mailer when no provider is set up: it sends nothing and says so by failing. @type {import('../types.js').Mailer} */
export const unconfiguredMailer = {
  async send() {
    throw new MailerError('mailer_not_configured');
  },
};

/**
 * Resend over fetch (POST https://api.resend.com/emails). No SDK.
 * @param {{ apiKey: string, from: string, replyTo: string, mailingAddress: string, fetch: typeof fetch }} options
 * @returns {import('../types.js').Mailer}
 */
export function createResendMailer({ apiKey, from, replyTo, mailingAddress, fetch }) {
  return {
    async send({ to, template, data }) {
      const mail = renderMail(template, data, { mailingAddress, requireAddress: true });
      const body = JSON.stringify({ from, to, subject: mail.subject, html: mail.html, text: mail.text, reply_to: replyTo, headers: mail.headers });
      let response;
      try {
        response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            // One key per logical send: the same message sent again carries the same key, so Resend delivers it once.
            'Idempotency-Key': `${template}/${await tokenHash(body)}`,
          },
          body,
        });
      } catch {
        // The fetch error is dropped: it could name the request.
        throw new MailerError('provider_unreachable');
      }
      // Resend's error body can echo the address, so only the status is kept.
      if (!response.ok) throw new MailerError('provider_rejected', response.status);
    },
  };
}

/** Providers by MAIL_PROVIDER name. Another provider is one more entry that returns a Mailer. */
export const PROVIDERS = {
  resend: createResendMailer,
};

/**
 * The mailer for this environment: the provider named by MAIL_PROVIDER (default "resend") when its key is set,
 * else the unconfigured mailer.
 * @param {Record<string, unknown>} env
 * @param {{ fetch: typeof fetch, providers?: Record<string, (options: any) => import('../types.js').Mailer> }} deps
 * @returns {import('../types.js').Mailer}
 */
export function createMailer(env, { fetch, providers = PROVIDERS }) {
  const settings = readMailEnv(env);
  if (!Object.hasOwn(providers, settings.provider) || !settings.apiKey) return unconfiguredMailer;
  return providers[settings.provider]({ ...settings, fetch });
}

/**
 * Whether mail can go out, as yes or no. Holds no setting's value, so the line is safe to log.
 * @param {Record<string, unknown>} env
 */
export function mailStatus(env, providers = PROVIDERS) {
  const settings = readMailEnv(env);
  const known = Object.hasOwn(providers, settings.provider);
  const configured = known && settings.apiKey !== '';
  const addressSet = hasMailingAddress(settings.mailingAddress);
  const yes = (b) => (b ? 'yes' : 'no');
  return {
    configured,
    addressSet,
    line: `mail status: provider ${known ? settings.provider : 'unknown'}, mailer configured: ${yes(configured)}, address set: ${yes(addressSet)}`,
  };
}
