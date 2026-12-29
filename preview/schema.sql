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
