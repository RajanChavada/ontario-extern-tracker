// Email templates and the fake mailer. There is no real mailer: nothing in this repo sends email.
// Every message ends with who sent it, why, how to reach us and the postal address, all from the contract.
import { contract } from '../contract.js';

const { brand, address, email: list, auth } = contract;

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function need(data, ...names) {
  for (const name of names) {
    if (data?.[name] == null || data[name] === '') throw new Error(`mailer: template needs "${name}"`);
  }
}

// Each template returns its subject, its paragraphs, an optional link, the reason the reader is getting it,
// and extra headers. `unsubscribeUrl` is set on list email only.
const TEMPLATES = {
  'confirm-signup'(data) {
    need(data, 'confirmUrl', 'unsubscribeUrl');
    return {
      subject: `Confirm your email for ${brand.name}`,
      paragraphs: ['Confirm your email to get new extern postings.', list.consentText],
      link: { label: 'Confirm my email', url: data.confirmUrl },
      after: ['We will not email you anything else until you confirm.'],
      purpose: `You are getting this because this address was entered on ${brand.site} to get the roundup of new postings. If that was not you, ignore this email and you will not hear from us again.`,
      unsubscribeUrl: data.unsubscribeUrl,
    };
  },
  'sign-in-code'(data) {
    need(data, 'code');
    return {
      subject: `Your ${brand.name} sign-in code`,
      paragraphs: [
        `Your sign-in code is ${data.code}`,
        `It works once and expires in ${auth.codeTtlSeconds / 60} minutes. If you did not ask for it, ignore this email.`,
      ],
      purpose: `You are getting this because someone asked to sign in to ${brand.name} with this address. This is not a marketing email.`,
    };
  },
  roundup(data) {
    need(data, 'postings', 'unsubscribeUrl', 'oneClickUrl');
    return {
      subject: `New extern postings (${data.postings.length})`,
      paragraphs: ['New postings since the last roundup. Each link opens our page for it, which links to the hospital.'],
      items: data.postings.map((p) => ({ label: `${p.hospital}: ${p.title}${p.closes ? `. ${p.closes}` : ''}`, url: p.url })),
      after: ["The hospital's page is the final word. Always confirm dates there."],
      purpose: `You are getting this because you signed up for the ${brand.name} roundup of new postings and confirmed this address.`,
      unsubscribeUrl: data.unsubscribeUrl,
      headers: {
        'List-Unsubscribe': `<${data.oneClickUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    };
  },
};

/**
 * @param {'confirm-signup'|'sign-in-code'|'roundup'} template
 * @param {Record<string, any>} data
 * @returns {import('../types.js').RenderedMail}
 */
export function renderMail(template, data) {
  if (!Object.hasOwn(TEMPLATES, template)) throw new Error(`mailer: unknown template "${template}"`);
  const m = TEMPLATES[template](data);
  const links = [...(m.link ? [m.link] : []), ...(m.items ?? [])];
  const footer = [
    `Sent by ${brand.sender} (${brand.site}).`,
    m.purpose,
    `Contact: ${brand.contactEmail}`,
    `Mailing address: ${address.postal}`,
    `${brand.independentShort}.`,
  ];

  const text = [
    ...m.paragraphs,
    ...links.map((l) => `${l.label}:\n${l.url}`),
    ...(m.after ?? []),
    '--',
    ...footer,
    ...(m.unsubscribeUrl ? [`Unsubscribe:\n${m.unsubscribeUrl}`] : []),
  ].join('\n\n') + '\n';

  const p = (s) => `<p>${escapeHtml(s)}</p>`;
  const a = (l) => `<p><a href="${escapeHtml(l.url)}">${escapeHtml(l.label)}</a></p>`;
  const html = [
    '<!doctype html>',
    `<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(m.subject)}</title></head><body>`,
    ...m.paragraphs.map(p),
    ...links.map(a),
    ...(m.after ?? []).map(p),
    '<hr>',
    ...footer.map(p),
    ...(m.unsubscribeUrl ? [a({ label: 'Unsubscribe', url: m.unsubscribeUrl })] : []),
    '</body></html>',
  ].join('\n');

  return { subject: m.subject, text, html, headers: m.headers ?? {} };
}

/**
 * A mailer that sends nothing. It renders each message and keeps it in `messages` for tests and the dev server.
 * @returns {import('../types.js').Mailer & { messages: Array<import('../types.js').MailMessage & import('../types.js').RenderedMail> }}
 */
export function createFakeMailer() {
  const messages = [];
  return {
    messages,
    async send({ to, template, data }) {
      messages.push({ to, template, data, ...renderMail(template, data) });
    },
  };
}
