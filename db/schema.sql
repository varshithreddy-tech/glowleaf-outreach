-- Glowleaf creator outreach schema. Idempotent: safe to run on every deploy.

CREATE TABLE IF NOT EXISTS runs (
  id              TEXT PRIMARY KEY,
  mode            TEXT NOT NULL CHECK (mode IN ('live','test')),
  status          TEXT NOT NULL CHECK (status IN ('accepted','rejected')),
  file_name       TEXT,
  file_hash       TEXT,
  errors          JSONB NOT NULL DEFAULT '[]',
  warnings        JSONB NOT NULL DEFAULT '[]',
  clock_offset_min DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS runs_hash_idx ON runs (mode, file_hash);
-- user = uploaded from the UI / API; eval = uploaded by the eval harness (hidden from the home page).
ALTER TABLE runs ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'user';

CREATE TABLE IF NOT EXISTS creators (
  run_id        TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  creator_id    TEXT NOT NULL,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL,
  niche         TEXT,
  standard_fee  INTEGER NOT NULL,
  max_fee       INTEGER NOT NULL,
  PRIMARY KEY (run_id, creator_id)
);

CREATE TABLE IF NOT EXISTS invites (
  run_id              TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  invite_id           TEXT NOT NULL,
  creator_id          TEXT NOT NULL,
  campaign            TEXT,
  deliverables        TEXT,
  post_deadline       TEXT,
  manager_email       TEXT NOT NULL,
  position            INTEGER NOT NULL,
  status              TEXT NOT NULL,
  fee                 INTEGER,
  offer               INTEGER NOT NULL,
  counter_used        BOOLEAN NOT NULL DEFAULT false,
  clarification_used  BOOLEAN NOT NULL DEFAULT false,
  reminder_sent       BOOLEAN NOT NULL DEFAULT false,
  creator_replied     BOOLEAN NOT NULL DEFAULT false,
  last_outbound_at    TIMESTAMPTZ,
  final_at            TIMESTAMPTZ,
  lock_until          TIMESTAMPTZ,
  PRIMARY KEY (run_id, invite_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id            BIGSERIAL PRIMARY KEY,
  run_id        TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  invite_id     TEXT,
  direction     TEXT NOT NULL CHECK (direction IN ('out','in')),
  kind          TEXT NOT NULL,
  to_addr       TEXT,
  from_addr     TEXT,
  subject       TEXT,
  body          TEXT,
  message_id    TEXT,
  in_reply_to   TEXT,
  delivery      TEXT NOT NULL DEFAULT 'recorded',  -- recorded (test) | sent | failed
  error         TEXT,
  sent_at       TIMESTAMPTZ NOT NULL,              -- run clock (virtual in test mode)
  real_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_run_idx ON messages (run_id, id);
CREATE INDEX IF NOT EXISTS messages_msgid_idx ON messages (message_id);

-- One row per inbound Message-ID: guarantees each message is processed exactly once.
CREATE TABLE IF NOT EXISTS processed_messages (
  message_id    TEXT PRIMARY KEY,
  run_id        TEXT,
  invite_id     TEXT,
  outcome       TEXT,
  processed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Opt-outs. Live runs: scope 'live' (global, by email). Test runs: scope = run id.
CREATE TABLE IF NOT EXISTS suppressions (
  scope       TEXT NOT NULL,
  email       TEXT NOT NULL,
  run_id      TEXT,
  invite_id   TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, email)
);

-- One summary per (run, manager), ever.
CREATE TABLE IF NOT EXISTS summaries (
  run_id         TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  manager_email  TEXT NOT NULL,
  lines          JSONB NOT NULL,
  sent_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (run_id, manager_email)
);

CREATE TABLE IF NOT EXISTS event_log (
  id         BIGSERIAL PRIMARY KEY,
  run_id     TEXT,
  invite_id  TEXT,
  event      TEXT NOT NULL,
  detail     JSONB,
  at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS event_log_run_idx ON event_log (run_id, id);

-- Named locks (IMAP poller) and small key/value state (last IMAP UID).
CREATE TABLE IF NOT EXISTS locks (
  name        TEXT PRIMARY KEY,
  lock_until  TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS kv (
  key    TEXT PRIMARY KEY,
  value  JSONB NOT NULL
);
