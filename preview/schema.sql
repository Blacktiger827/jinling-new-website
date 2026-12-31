-- Only apply to INQUIRY_TEST_DB. Never bind this database to production.
CREATE TABLE IF NOT EXISTS preview_inquiries (
  owner TEXT NOT NULL, id TEXT NOT NULL, created INTEGER NOT NULL, data TEXT NOT NULL,
  PRIMARY KEY (owner,id)
);
CREATE INDEX IF NOT EXISTS preview_by_owner ON preview_inquiries(owner, created);
CREATE TABLE IF NOT EXISTS preview_outbox (
  owner TEXT NOT NULL, id TEXT NOT NULL, state TEXT NOT NULL,
  PRIMARY KEY (owner,id)
);
CREATE TABLE IF NOT EXISTS preview_sessions (
  session TEXT PRIMARY KEY, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS preview_parts (
  owner TEXT NOT NULL, id TEXT NOT NULL, slot INTEGER NOT NULL,
  part_no INTEGER NOT NULL, payload BLOB NOT NULL,
  PRIMARY KEY (owner,id,slot,part_no),
  FOREIGN KEY (owner,id) REFERENCES preview_inquiries(owner,id) ON DELETE CASCADE
);


-- One non-reusable allowance for the private preview service. No user content.
CREATE TABLE IF NOT EXISTS preview_mail_run (
  slot INTEGER PRIMARY KEY CHECK(slot = 1),
  opened INTEGER NOT NULL, expires INTEGER NOT NULL,
  state TEXT NOT NULL, inquiry TEXT, claimed INTEGER, message_id TEXT
);

-- Preview staff are separate from the tester cookie. Slots 1–5 have equal rights.
CREATE TABLE IF NOT EXISTS preview_admins (
  slot INTEGER PRIMARY KEY CHECK(slot BETWEEN 1 AND 5),
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1))
);
CREATE TABLE IF NOT EXISTS preview_admin_codes (
  email TEXT PRIMARY KEY REFERENCES preview_admins(email) ON DELETE CASCADE,
  challenge TEXT NOT NULL, digest TEXT NOT NULL, issued INTEGER NOT NULL,
  attempts INTEGER NOT NULL, window_start INTEGER NOT NULL, sends INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS preview_admin_sessions (
  digest TEXT PRIMARY KEY, email TEXT NOT NULL REFERENCES preview_admins(email) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS preview_admin_expiry ON preview_admin_sessions(expires);
