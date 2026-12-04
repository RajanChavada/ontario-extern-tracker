// JSDoc types for the server. No runtime code.
// Design: docs/product/build-log/03-architecture.md sections 7 to 9.

/**
 * @typedef {Object} Config  What readEnv() returns. Handlers read settings from here, never from the raw env.
 * @property {'production'|'preview'} environment
 * @property {string} siteUrl          origin of the website, no trailing slash
 * @property {string} authSecret       key for every keyed hash
 * @property {string} stripeSecretKey  may be empty: checkout then answers 500 misconfigured
 * @property {string} stripeWebhookSecret may be empty: the webhook then answers 500 misconfigured
 * @property {string} stripePriceId
 * @property {string} stripeMetadataApp
 * @property {string} appleBundleId
 * @property {string} appleProductId
 */

/**
 * @typedef {Object} Store  SQL port. Production: D1. Tests and the dev server: node:sqlite in memory.
 * @property {(sql: string, ...params: SqlValue[]) => Promise<Row|null>} first
 * @property {(sql: string, ...params: SqlValue[]) => Promise<Row[]>} all
 * @property {(statements: { sql: string, params?: SqlValue[] }[]) => Promise<Row[][]>} batch  one transaction, all or nothing; returns the rows of each statement
 */
/** @typedef {string|number|null} SqlValue */
/** @typedef {Record<string, any>} Row */

/**
 * @typedef {Object} MailMessage
 * @property {string} to
 * @property {'confirm-signup'|'sign-in-code'|'welcome'|'roundup'} template
 * @property {Record<string, any>} data
 */
/** @typedef {{ send(message: MailMessage): Promise<void> }} Mailer  rejects with a MailerError (server/ports/mailer.js) when nothing was sent */
/** @typedef {{ subject: string, text: string, html: string, headers: Record<string, string> }} RenderedMail */

/** @typedef {{ now(): number }} Clock  unix seconds */
/** @typedef {{ bytes(n: number): Uint8Array }} Random */

/**
 * @typedef {Object} CheckoutParams
 * @property {string} priceId
 * @property {string} clientReferenceId  the account id
 * @property {string} customerEmail
 * @property {string} metadataApp
 * @property {string} successUrl
 * @property {string} cancelUrl
 */
/** @typedef {{ createCheckoutSession(params: CheckoutParams, idempotencyKey: string): Promise<{ id: string, url: string }> }} StripePort */

/**
 * @typedef {Object} AppleTx  The fields read from Apple's signed transaction. Dates are milliseconds, as Apple sends them.
 * @property {string} [bundleId]
 * @property {string} [productId]
 * @property {string} [originalTransactionId]
 * @property {string} [transactionId]
 * @property {string} [environment]     'Production' or 'Sandbox'
 * @property {number} [revocationDate]
 * @property {number} [signedDate]
 */
/**
 * @typedef {Object} AppleNote  A verified App Store Server Notification (version 2).
 * @property {string} notificationType
 * @property {string} [subtype]
 * @property {string} notificationUUID
 * @property {number} [signedDate]      milliseconds
 * @property {AppleTx|null} transaction the nested signed transaction, already verified. null when the notification has none.
 */
/**
 * @typedef {Object} AppleVerifier
 * @property {(jws: string) => Promise<AppleTx|null>} verifyTransaction
 * @property {(signedPayload: string) => Promise<AppleNote|null>} verifyNotification
 */

/**
 * @typedef {Object} Ports
 * @property {Store} store
 * @property {Mailer} mailer
 * @property {Clock} clock
 * @property {Random} random
 * @property {StripePort} stripe
 * @property {AppleVerifier} apple
 */

/**
 * @typedef {Object} Entitlement  One purchase.
 * @property {'apple'|'stripe'} source
 * @property {string} externalId
 * @property {string|null} accountId
 * @property {number|null} grantedAt
 * @property {number|null} revokedAt
 * @property {'refund'|'revoke'|'dispute'|null} revokeReason
 */

/** @typedef {{ id: string, email: string, tokenHash: string }} Account  the signed-in account and the session that proved it */

/** @typedef {(request: Request, config: Config, ports: Ports) => Promise<Response>} Handler */

export {};
