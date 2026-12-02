-- Extern Insider: accounts, the pass, sign-in, rate limits, question sets and the email list.
-- All integer times are unix seconds. "Keyed hash" means HMAC-SHA256 with AUTH_SECRET.
-- Design: docs/product/build-log/03-architecture.md sections 7.1 and 9.

CREATE TABLE accounts (
  id         TEXT PRIMARY KEY,       -- emailKey(email): 32 hex chars of the keyed hash of 'acct:' + email
  email      TEXT NOT NULL UNIQUE,   -- trimmed, lower case. The only place a raw email is stored for an account.
  created_at INTEGER NOT NULL
);

CREATE TABLE entitlements (
  source        TEXT NOT NULL CHECK (source IN ('apple','stripe')),
  external_id   TEXT NOT NULL,       -- stripe: payment intent id. apple: originalTransactionId ('sandbox:' + id in Sandbox).
  account_id    TEXT,                -- the owner. No foreign key on purpose: the row outlives the account.
  granted_at    INTEGER,             -- null only on a row that a refund created before the purchase was seen
  revoked_at    INTEGER,             -- set once. No handler clears it.
  revoke_reason TEXT CHECK (revoke_reason IN ('refund','revoke','dispute')),
  PRIMARY KEY (source, external_id), -- one purchase, one row, so at most one owner
  CHECK (account_id IS NULL OR granted_at IS NOT NULL)
);
CREATE INDEX entitlements_by_account ON entitlements (account_id) WHERE account_id IS NOT NULL;

CREATE TABLE provider_events (       -- one receipt per provider event. No payload, so no email or card data is kept.
  source      TEXT NOT NULL,
  event_id    TEXT NOT NULL,         -- Stripe event.id or Apple notificationUUID
  type        TEXT NOT NULL,
  external_id TEXT,
  outcome     TEXT NOT NULL CHECK (outcome IN ('grant','revoke','ignore')),
  received_at INTEGER NOT NULL,
  PRIMARY KEY (source, event_id)
);

CREATE TABLE login_codes (
  email_key  TEXT PRIMARY KEY,       -- same value as accounts.id. One live code per email. No raw email before sign-in.
  code_hash  TEXT NOT NULL,          -- hex keyed hash of 'code:' + email_key + ':' + code
  expires_at INTEGER NOT NULL,       -- created + 600
  attempts   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,       -- hex SHA-256 of a random 32-byte token. The token is never stored.
  account_id TEXT NOT NULL REFERENCES accounts(id),
  client     TEXT NOT NULL CHECK (client IN ('web','ios')),
  expires_at INTEGER NOT NULL        -- created + 365 days
);
CREATE INDEX sessions_by_account ON sessions (account_id);

CREATE TABLE rate_limits (           -- key = keyed hash of 'rl:' + scope + ':' + subject. Never a raw IP or email.
  key          TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  hits         INTEGER NOT NULL,
  PRIMARY KEY (key, window_start)
);

CREATE TABLE question_sets (
  id        TEXT PRIMARY KEY,
  position  INTEGER NOT NULL,
  full_json TEXT NOT NULL            -- the full set, locked questions included. Served only to a pass holder.
);

CREATE TABLE subscribers (
  email              TEXT PRIMARY KEY,
  status             TEXT NOT NULL CHECK (status IN ('pending','confirmed','unsubscribed')),
  confirm_token_hash TEXT,           -- hex SHA-256 of the random token in the confirmation link
  manage_token_hash  TEXT,           -- hex SHA-256 of the token in every unsubscribe link
  created_at         TEXT NOT NULL,  -- ISO datetime, UTC
  confirmed_at       TEXT,
  unsubscribed_at    TEXT
);

CREATE TABLE consent_records (       -- the proof of consent. No IP address on purpose (decision D-012).
  id           TEXT PRIMARY KEY,     -- the confirm_token_hash of the signup that made it
  email        TEXT NOT NULL,
  kind         TEXT NOT NULL,        -- 'email_roundup'
  text_version TEXT NOT NULL,
  text_shown   TEXT NOT NULL,
  surface      TEXT NOT NULL,        -- which form was used, e.g. 'web-home' or 'ios-first-open'
  granted_at   TEXT NOT NULL,        -- ISO datetime, UTC
  confirmed_at TEXT,
  withdrawn_at TEXT
);
CREATE INDEX consent_records_by_email ON consent_records (email);
