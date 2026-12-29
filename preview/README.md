# Inquiry review environment

This branch is for preview only. Hold the production merge.

- Open /inquiry-preview on the branch deployment to find all sixteen test links. Use fictional records. The review screen is a per-tester sandbox, not a staff portal. It has no access to production data. Click the reference in the table for the internal email preview, status and deletion controls.
- With no test bindings, records and file metadata live only in sessionStorage in the current tab. File bytes stay on the device. There is no email delivery or automatic WhatsApp recipient.
- A connected preview requires a dedicated **preview-only** D1 binding INQUIRY_TEST_DB initialized with schema.sql, a private preview R2 binding INQUIRY_TEST_FILES, and TEST_TURNSTILE_SITEKEY and TEST_TURNSTILE_SECRET issued for the preview host. Never bind production resources. Do not expose the connected preview without access controls and rate limiting. Expire the private test bucket and purge test rows after review. The cookie grants access to that tester's session for 24 hours. Never use live customer files.
- To configure WhatsApp, set the preview variable TEST_WHATSAPP to the approved country code and number, digits only.
- The local harness uses Node 24, Miniflare 3 and the static export in site/out. Run npm run build from site first. From repository root run node preview/local.cjs, or add --browser for browser-only mode. JL_MINIFLARE can point to a local installation. Test stores are ephemeral. Localhost skips Turnstile and uses a non-delivering test outbox. File signature checks are not malware scanning.
- Run node preview/check.cjs http://127.0.0.1:8796 from repository root using Playwright and Chrome. JL_PLAYWRIGHT can specify a local installation. JL_TMP can point to a screenshot directory ending in a separator.
- Before any production release, replace the preview-only session UI with authenticated roles, validate live challenge and email delivery, implement production file isolation, retention, backup and alerts, test privacy and recovery, and obtain explicit approval. Never enable the test endpoints on the live origin.
