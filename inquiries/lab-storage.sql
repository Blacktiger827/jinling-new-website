-- Ephemeral preview only. Never apply this adapter to the business database.
CREATE TABLE IF NOT EXISTS iq_lab_bytes (
 object_key TEXT NOT NULL, part INTEGER NOT NULL, payload BLOB NOT NULL, created INTEGER NOT NULL,
 PRIMARY KEY(object_key,part)
);
CREATE INDEX IF NOT EXISTS iq_lab_created ON iq_lab_bytes(created);
