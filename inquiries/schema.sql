-- Apply to a dedicated D1 database. No customer data or credentials in migrations.
CREATE TABLE IF NOT EXISTS iq (
 seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, owner TEXT NOT NULL,
 created INTEGER NOT NULL, contact INTEGER NOT NULL, fingerprint TEXT NOT NULL,
 status TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), held INTEGER, trashed INTEGER,
 reviewed INTEGER, linked TEXT, token TEXT, version INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS iq_recent ON iq(created);
CREATE INDEX IF NOT EXISTS iq_by_owner ON iq(owner,created);
CREATE INDEX IF NOT EXISTS iq_duplicate ON iq(fingerprint,created);
CREATE INDEX IF NOT EXISTS iq_review ON iq(status,held);
CREATE INDEX IF NOT EXISTS iq_contact ON iq(contact);
CREATE TABLE IF NOT EXISTS iq_files (
 id TEXT NOT NULL REFERENCES iq(id) ON DELETE CASCADE, slot INTEGER NOT NULL CHECK(slot BETWEEN 0 AND 2),
 object_key TEXT NOT NULL UNIQUE, uploaded INTEGER NOT NULL, expires INTEGER NOT NULL, held INTEGER NOT NULL,
 content_hash TEXT NOT NULL, removed INTEGER, PRIMARY KEY(id,slot)
);
CREATE INDEX IF NOT EXISTS iq_expiry ON iq_files(removed,expires);
CREATE TABLE IF NOT EXISTS iq_jobs (
 job TEXT PRIMARY KEY, id TEXT NOT NULL REFERENCES iq(id) ON DELETE CASCADE,
 kind TEXT NOT NULL, state TEXT NOT NULL, due INTEGER NOT NULL, updated INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0, claim TEXT, provider TEXT, mask INTEGER NOT NULL DEFAULT 0,
 reason TEXT, text_only INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS iq_jobs_due ON iq_jobs(state,due);
CREATE INDEX IF NOT EXISTS iq_jobs_id ON iq_jobs(id,updated);
CREATE UNIQUE INDEX IF NOT EXISTS iq_provider ON iq_jobs(provider) WHERE provider IS NOT NULL;
CREATE TABLE IF NOT EXISTS iq_log (
 seq INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, action TEXT NOT NULL, ref TEXT, actor TEXT
);
CREATE INDEX IF NOT EXISTS iq_log_at ON iq_log(at);
CREATE TABLE IF NOT EXISTS iq_health (
 name TEXT PRIMARY KEY, since INTEGER NOT NULL, last_at INTEGER NOT NULL, failures INTEGER NOT NULL, notified INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS iq_runs (
 task TEXT PRIMARY KEY, started INTEGER NOT NULL, state TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS iq_rollup (
 month TEXT NOT NULL, source TEXT NOT NULL, product TEXT NOT NULL, total INTEGER NOT NULL,
 PRIMARY KEY(month,source,product)
);
CREATE TABLE IF NOT EXISTS iq_erased (id TEXT PRIMARY KEY, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS iq_limits (key TEXT PRIMARY KEY, at INTEGER NOT NULL, n INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS iq_limits_at ON iq_limits(at);

-- A click is never itself an inquiry. Staff can link a received message once.
CREATE TABLE IF NOT EXISTS iq_wa (
 ref TEXT PRIMARY KEY, created INTEGER NOT NULL, expires INTEGER NOT NULL, data TEXT NOT NULL CHECK(json_valid(data))
);
CREATE INDEX IF NOT EXISTS iq_wa_expires ON iq_wa(expires);
CREATE UNIQUE INDEX IF NOT EXISTS iq_wa_link ON iq(json_extract(data,'$.waRef')) WHERE json_extract(data,'$.waRef') IS NOT NULL;
