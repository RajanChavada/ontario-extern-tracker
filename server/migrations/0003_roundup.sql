-- The weekly roundup, sent by the Worker in workers/roundup/. Applied after 0002_checkouts.sql.
-- A run is keyed by its week, so a second cron firing finds the run and does not start another.
-- Each recipient is claimed in roundup_sends before the send, so no one gets the same roundup twice.

CREATE TABLE roundup_runs (
  run_key       TEXT PRIMARY KEY,   -- the Monday (UTC) of the run's week, e.g. '2026-11-30'
  status        TEXT NOT NULL CHECK (status IN ('sending','done','skipped')),  -- skipped: no new postings, nothing sent
  postings_json TEXT NOT NULL,      -- the postings this run announces, fixed when it starts, so a resumed run sends the same list
  started_at    TEXT NOT NULL,      -- ISO datetime, UTC
  finished_at   TEXT
);

CREATE TABLE roundup_sends (        -- one row per recipient per run
  run_key    TEXT NOT NULL,
  email      TEXT NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('sending','sent','failed')),  -- sending: claimed, outcome not written yet
  updated_at TEXT NOT NULL,
  PRIMARY KEY (run_key, email)
);
