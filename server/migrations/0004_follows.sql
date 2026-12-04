-- Following a hospital (audit F60). Applied after 0003_roundup.sql. Safe to run twice.
-- Rows are written only while FOLLOW_HOSPITAL is "1". With it off, this table stays empty.
-- Daily alerts (audit F59) need no table: a daily run is a roundup_runs row keyed 'day-YYYY-MM-DD' (UTC).

CREATE TABLE IF NOT EXISTS follows (
  email       TEXT NOT NULL,        -- a subscribers.email
  hospital_id TEXT NOT NULL,        -- a hospital id from the public feed, e.g. 'sickkids'
  created_at  TEXT NOT NULL,        -- ISO datetime, UTC
  PRIMARY KEY (email, hospital_id)
);

-- Unsubscribing, by link, one-click, account deletion or by hand, also forgets what the address followed.
CREATE TRIGGER IF NOT EXISTS follows_end_on_unsubscribe AFTER UPDATE OF status ON subscribers
WHEN NEW.status = 'unsubscribed'
BEGIN
  DELETE FROM follows WHERE email = NEW.email;
END;
