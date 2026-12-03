-- Pending Stripe Checkout sessions, and payments flagged to be refunded as duplicates.
-- Applied after 0001_init.sql. Design: a second payment is refused while a session is open,
-- and a late webhook for a second paid session is recorded as a refund flag, not a second pass.

CREATE TABLE checkout_sessions (
  account_id TEXT PRIMARY KEY,     -- at most one remembered session per account
  session_id TEXT NOT NULL,
  url        TEXT NOT NULL,        -- returned again while the session is still open
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL      -- unix seconds; Stripe Checkout sessions last 24 hours
);

CREATE TABLE refund_flags (
  source      TEXT NOT NULL,
  external_id TEXT NOT NULL,       -- the Stripe payment intent that should be refunded
  account_id  TEXT,
  reason      TEXT NOT NULL CHECK (reason IN ('duplicate')),
  flagged_at  INTEGER NOT NULL,
  PRIMARY KEY (source, external_id)
);
