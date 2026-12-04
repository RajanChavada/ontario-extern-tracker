// Pure: the record that proves someone asked for the email roundup.
import { contract } from '../contract.js';

/** The forms that can sign someone up. A consent record names the one that was used. */
export const SURFACES = [
  'web-home', 'web-mobile', 'web-email', 'web-pass-checkbox', 'web-posting', 'web-after-apply', 'web-guide', 'web-home-end',
  'ios-first-open', 'ios-priming', 'ios-alerts-off', 'ios-add-email-checkbox',
];

/**
 * Builds a consent record, or null when the form did not show the current consent text.
 * Holds the time, the exact text, its version, the form and the address. No IP address (decision D-012).
 * @param {{ id: string, email: string, surface: unknown, consentVersion: unknown, at: number }} input  `at` in unix seconds
 */
export function consentRecord({ id, email, surface, consentVersion, at }) {
  if (!SURFACES.includes(surface) || consentVersion !== contract.email.consentVersion) return null;
  return {
    id,
    email,
    kind: 'email_roundup',
    textVersion: contract.email.consentVersion,
    textShown: contract.email.consentText,
    surface,
    grantedAt: isoTime(at),
  };
}

/** How long a confirmation link works. The confirmation email states it, and confirmSignup enforces it. */
export const CONFIRM_LINK_DAYS = 7;

/** Unix seconds to the ISO text the email-list tables store. */
export const isoTime = (seconds) => new Date(seconds * 1000).toISOString();
