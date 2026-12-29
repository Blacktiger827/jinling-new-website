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
