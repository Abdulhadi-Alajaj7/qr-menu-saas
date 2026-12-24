# Vefa pilot deployment and operations — phase 7

This is a readiness runbook, not a live deployment or certification. Use a
separate staging Atlas database and a test merchant before production. No payment
provider, paid cloud resources, or production data changes are required.

## Single-origin preview on Render

[Official web service guide](https://render.com/docs/web-services) ·
[Free service limits](https://render.com/docs/free) · [Node version](https://render.com/docs/node-version)

1. Create a Render Web Service using **feature/loyalty-platform**, keeping the
   repository root as the root directory. Choose **Free** for a preview only.
2. Runtime Node (24 LTS), build command:
   `npm ci --prefix backend --omit=dev && npm ci --prefix frontend --include=dev && npm run build --prefix frontend`.
3. Start command: `npm start --prefix backend`.
4. Set secret variables on the provider, not in Git:
   - `NODE_ENV=production`, `SERVE_FRONTEND=true`.
   - `MONGODB_URI`, `MONGODB_DB_NAME=vefa_loyalty_staging` (ensure this name is
     also in the URI if it contains a database), `JWT_ACCESS_SECRET` (64 random hex characters).
   - `LOYALTY_CONTACT_PHONE` optional initial public contact; editable in admin.
   - Set `TRUST_PROXY_HOPS` only after confirming the host's proxy chain and that
     direct untrusted access cannot spoof client IPs. Default 0 is safe but behind
     a proxy IP rate limits may be shared across users. Verify actual client IP
     handling and auth rate limiting before public use.
   - Leave WhatsApp, Web Push, Google Wallet and Apple Wallet integrations off
     until their credentials, HTTPS callbacks, consent and charges are verified.
5. Set health check path to `/api/v1/health/ready`. Render supplies PORT.
   The backend serves only compiled `frontend/dist` files and SPA routes,
   with same-origin API requests, secure refresh cookies and no cached API data.
6. Once live, run the existing admin creation script on a trusted machine with
   the staging database variables and a strong password. Do not paste credentials
   into a GitHub issue or browser console. Verify the landing, admin and merchant logins.
7. When ready to switch to a custom domain, update provider origin environment
   variables and reprint the shop QR using the final HTTPS hostname.

Free hosts may sleep, delay startup and stop scheduled workers. Do **not** promise
timely automatic reminders or Wallet updates on sleeping infrastructure.
Production requires a continuously running worker/API, confirmed backup and recovery,
network allow-list and operational monitoring. Confirm current provider pricing
and quotas before purchasing services.

## Physical-device pilot (manual release gate)

- [ ] HTTPS shop QR from a printed counter sign, iOS Safari and Android Chrome.
- [ ] Create card, reload, scan manual code (including leading zeros), camera
      permissions allowed/denied and QR read on the real cashier device.
- [ ] Record visit, reject duplicate/replayed operation, redeem only when eligible.
- [ ] Save a private recovery code; restore on a different browser/device;
      old browser credential and old cashier QR/code no longer work. New
      recovery code is saved; old one is rejected. Wallet passes previously
      installed remain connected; use platform-specific removal for lost devices.
- [ ] Test all three languages and narrow mobile screens; try slow/failed network.
- [ ] Cross-tenant and cashier authorization checks; subscription expiry and renewal.
- [ ] Validate date/number analytics, 7/30/90-day period, zero data and CSV download.
- [ ] Confirm consent, delivery and opt-out for every live notification provider.
- [ ] Review backup/restore exercise, production secret rotation, rate limits,
      database IP access and incident contacts. Record pilot consent and results.

## Manual database backup (operator machine)

Install the official [MongoDB Database Tools](https://www.mongodb.com/docs/database-tools/mongodump/).
Use a database account with read permissions on the intended Vefa database. Do not
use the old menu database. The script requires an explicit `vefa_` database prefix,
an existing output directory **outside the Git repository**, and the URI database
(if present) must match. Run from backend:

```bash
npm run backup -- "/path/to/private/encrypted/backup-directory"
```

Windows example: `npm run backup -- "D:\VefaBackups"` (create the directory and
enable BitLocker or other appropriate encrypted storage first).

The command makes a private compressed MongoDB archive. It does not delete,
change, or restore any database and does not print the URI. The archive itself is
**not encrypted by mongodump**: secure permissions/ACLs and encrypted storage are
required. Do not upload archives to GitHub or public cloud folders. On Windows
restrict folder access to the operator; POSIX mode bits are not Windows ACLs.
Temporary configuration containing the private URI is removed upon normal exit.
Use an encrypted operator disk and restricted temp directory.

Pause writes and workers during logical backup for a consistent snapshot, or use
a supported point-in-time backup product. A per-database logical dump is not a
guaranteed concurrent transaction-consistent point-in-time snapshot. Keep multiple
dated copies in two private locations with retention defined by your data policy.
Restore and inspect an isolated **disposable** database before a live migration.
See [mongorestore documentation](https://www.mongodb.com/docs/database-tools/mongorestore/).
Never use overwrite/drop against the production database as a routine test.
No automatic backup scheduling or live restore is enabled by this code.
