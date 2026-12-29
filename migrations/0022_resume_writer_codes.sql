-- Resume writer codes: each code unlocks a limited number of AI resume rewrites.
-- Only a SHA-256 hash of the code is stored. A code made for an email keeps a hash of
-- that email plus a masked hint (for the admin list), never the address itself.
-- A code made without an email belongs to the first account that uses it (user_id).
-- Additive only: rolling the application back leaves these tables unused.
CREATE TABLE IF NOT EXISTS resume_writer_codes (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  code_hint TEXT NOT NULL,
  email_hash TEXT,
  email_hint TEXT NOT NULL DEFAULT '',
  user_id TEXT,
  max_uses INTEGER NOT NULL DEFAULT 3 CHECK (max_uses BETWEEN 1 AND 25),
  uses INTEGER NOT NULL DEFAULT 0 CHECK (uses >= 0),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  expires_at TEXT,
  revoked_at TEXT,
  last_used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_resume_writer_codes_created
  ON resume_writer_codes(created_at DESC);

-- Every attempt to use a code is logged: who tried, which saved review, and what happened.
-- A 'written' event's id identifies that draft. Updates made from the person's answers
-- are 'revised' events whose parent_id is the draft they belong to.
-- The resume text, the answers and the written draft are never stored here.
CREATE TABLE IF NOT EXISTS resume_writer_events (
  id TEXT PRIMARY KEY,
  code_id TEXT REFERENCES resume_writer_codes(id),
  user_id TEXT NOT NULL,
  report_id TEXT,
  parent_id TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('written', 'revised', 'failed', 'not_found', 'wrong_account', 'revoked', 'expired', 'used_up', 'rate_limited')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_resume_writer_events_code
  ON resume_writer_events(code_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_resume_writer_events_user
  ON resume_writer_events(user_id, outcome, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_resume_writer_events_parent
  ON resume_writer_events(parent_id, outcome);
