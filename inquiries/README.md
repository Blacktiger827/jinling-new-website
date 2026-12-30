# Inquiry processing

This branch is a private integration preview. Never merge it as an instruction to release. The current site gateway only recognizes the preview hostname and the preview environment. There is no production route.

## Preview

Use the existing branch alias /inquiry-preview for an isolated tester session and /inquiry-preview?staff=1 for the staff view. Enter synthetic data only. The staff view combines earlier shared demos and new test rows, and the tester sees only their own session. A staff code is required for review actions. The old one-shot email experiment remains spent. No new inquiry, manual resend, digest or alert can send mail here. Staff authentication is a separate service.

Apply schema.sql and lab-storage.sql to the test D1 alongside ../preview/schema.sql. Bind the internal Worker as INQUIRY_PHASE_LAB in Pages Preview only. Use worker.mjs with its imports, substituting lab-transport.mjs for transport.mjs. Configure MODE=preview, LAB_CHUNKS=yes, DB pointing at the test D1, no mail bindings, no public URLs or routes and a five-minute cleanup schedule. The temporary D1 adapter uses 256 KiB parts. Rows are hidden after 24 hours and cleaned on scheduled runs. Do not use it for production. Remove the schedule and preview credentials at retirement.

## Delivery and recovery

- Store the request and initial notification atomically. A browser retry with the same ID returns its receipt. Similar content under a new ID is flagged for review and still notified. The fingerprint covers normalized email, message, product and attachment names and lengths.
- Notify immediately for text-only inquiries. Wait up to two minutes plus the next scheduler tick for incomplete uploads. Retry missing uploads with the same ID for up to one hour. Later files can generate a separate attachment update. Compare the stored length and SHA-256 before delivery.
- A failure before send is retried after 1, 5 and 15 minutes. An uncertain handoff enters manual review. Check the inbox and provider event before resending. Provider acceptance, delivered status and manual inbox confirmation have different meanings. A confirmed failed message with files queues one text fallback. Only the internal inquiry inbox receives sales notifications. No customer autoresponder.
- Quarantine withholds delivery and blocks file access. Releasing a held inquiry queues text only. File validation checks limits, extensions and signatures, including workbook metadata. It is not antivirus scanning. Keep inbox and endpoint malware protection enabled.
- Review idle contacts after 24 months. The recycle bin lasts 7 days. Quarantine lasts 30 days with 48-hour and last-three-days review counts. Expire pending files after 7 days and delivered files one hour after a verified delivery event, subject to the earlier expiry. Keep rate counters 7 days, activity logs 90 days, and monthly anonymous aggregates up to 5 years.
- At 03:00 Beijing time create a private encrypted SQL snapshot, verify decryption and rotate after 30 days. The snapshot excludes raw attachments and staff login data. Run node inquiries/verify-backup.cjs <date>.sql.gcm with BACKUP_KEY from the secure vault to validate in disposable SQLite. Before recovery reconcile erasures since the snapshot, expire stale objects and lock all in-flight sends for review. Maintain a separate company-controlled monthly export. The snapshot is bounded for small databases. Monitor backup failure and use provider export before reaching that bound.
- At 09:00 Beijing time issue the daily review digest if needed. Health checks use configured endpoints. Independent monitoring is necessary for a complete Worker, database or email outage.

## Remaining release gates

Use a separate production D1 with schema.sql only, two private R2 buckets FILES and BACKUPS, retention rules for orphaned objects and backups, and a securely stored base64 32-byte BACKUP_KEY. Never copy test rows or admin sessions. Confirm the real sender, restricted INFO_ONLY and ALERTS bindings, FROM, SENDING_DOMAIN, verified ADMIN, delivery event subscription and queue. Leave OWNER_ALERTS off pending approval. Use MODE=live with transport.mjs, no LAB_CHUNKS and a one-minute scheduler. Confirm quotas with a full-size message, actual delivery and failure events, alerts and a restore exercise. Confirm independent monitoring, SITE_CHECK, FORM_CHECK and ADMIN_CHECK. Production must use its own authenticated gateway, host and Turnstile checks, approved staff roles, rate limits and customer-facing wording. Keep administrative and storage services private. Production changes require separate approval.

## Local verification

Run node inquiries/check.cjs and node inquiries/check-gateway.cjs with Node 24, Miniflare and esbuild available, or set JL_MINIFLARE and JL_ESBUILD to their local module paths. These checks use in-memory stores and captured or disabled transport. No external delivery. The legacy preview checks live under ../preview.
