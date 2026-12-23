# Vefa — Digital Loyalty Platform (working name)

Independent loyalty branch derived from QR Menu SaaS. The old menu system is preserved on `main`; no menu, restaurant, mock-payment or old public-menu API is mounted in this branch.

## Local setup
Node 24 recommended. MongoDB must support transactions (replica set/Atlas).
1. In `backend`, copy `.env.example` to `.env`. Set your existing MongoDB URI, **MONGODB_DB_NAME=vefa_loyalty** (explicit database name overrides the URI path), and a randomly generated 64-character hex JWT access secret. The branch rejects `qr_menu_saas`. No database is dropped.
2. `cd backend && npm ci && npm run admin:create` — enter a new admin name, email and strong password interactively; no default credentials.
3. `npm run dev` in the backend.
4. In another terminal: `cd frontend && npm ci && npm run dev`. Open the Vite localhost URL.
5. Sign in as the Super Admin. **Settings** → set contact WhatsApp number (international digits including country code) and optional support email. **Plans & offers** → configure actual prices/currencies and optional offer windows. **Merchants** → create verified merchant account, manually deliver one-time password, activate subscriptions only after confirmed payment.

## Implemented administration
- Overview from actual account and payment-record data, separated by currency; trial, active, expired, suspended and due-in-48-hours counts.
- Search, filter, sort, page, create and edit merchant accounts. Phone changes require manual re-verification; passwords are regenerated and previous sessions invalidated. Suspend/reactivate, reset password, renew, correct dates or end immediately.
- Seven-day trial begins at creation. Admin records the actual manual payment and currency; paid extensions preserve unused paid time. Optimistic revisions prevent duplicate renewals from stale UI. Changes and audit records are transactional.
- Contact settings, live plan prices and time-limited offers, audit history, manual renewal reminder links (consent required), optional official WhatsApp worker. No payment gateway or automatic WhatsApp send configured by default.
- Three-language original landing, keyboard-friendly QR/manual-code simulation, reduced-motion support. Tutorial illustrations are not live customer cards. Account recovery must go through the admin.

## Loyalty system — Phase 3
1. As Super Admin, create a merchant and share their verified phone and one-time password privately. In `/login`, the merchant signs in with their phone and must change the temporary password.
2. Merchant `/dashboard` → **Loyalty card**: set name, reward, 2–30 stamps, color, optional logo and save. One program per merchant; the stable shop QR can be downloaded or printed. **Existing cards retain their original reward and target even after changes**. Pausing a program prevents new cards and checkout operations.
3. The shop QR opens `/card/:slug` on the customer’s phone. The customer explicitly creates a card, with no account or app. Scanning the same shop QR in the same browser restores the card via a cryptographically random private secret stored on that device. The database stores the secret hash, not the raw secret. The public QR and eight-digit manual code are separate from the private access secret. No cross-device or cleared-storage recovery is implemented yet.
4. Merchant **Cashiers** → create a staff account with name and a unique login email. Share the generated password privately; the cashier signs in via `/login` and changes it first. Cashiers use `/cashier`; the owner can also use `/dashboard/cashier`. Disable/reset immediately invalidates previous staff sessions.
5. Cashier opens the camera (ZXing QR decoder; HTTPS or localhost and browser permission required), or enters the eight-digit code including leading zeros. Confirm one stamp for a visit. Once the target is reached, redeem the reward; the card resets to zero and the next cycle begins. Every operation is written transactionally with the employee, card, revision and time. Duplicate requests replay a receipt instead of applying the operation again, and stale revisions are rejected.
6. Owner overview, customers and activity show actual database counts and event history. Subscription expiry or suspension blocks new loyalty transactions server-side; existing customer cards remain readable with retained progress. Owners only see their own tenant and cashiers cannot access owner/admin endpoints.

New MongoDB collections: `loyalty_programs`, `loyalty_cards`, `loyalty_events`; cashier accounts use existing `users` and `refreshsessions`. Indexes/collections are initialized automatically. No database reset, migration with deletion, or admin re-creation is needed.

**Local QR warning:** a link containing localhost cannot open the development computer’s server on another phone. To test across physical devices use a reachable HTTPS deployment. The manual path works on local desktop; the camera must be tested on the actual device.

## Tests
`cd backend && npm test` and `cd frontend && npm test` (run `npx playwright install chromium` once). Frontend tests mock API responses. Backend pure/HTTP and real MongoDB integration tests validate the existing commercial system and complete loyalty flow, tenant isolation, duplicate/stale operations, reward state, password/session changes and expiry. Real DB tests run in GitHub Actions with an isolated local replica set. Only enable `LOYALTY_MONGO_INTEGRATION=true` with the documented localhost URI, never against a production or Atlas database. Each test creates and removes only a randomly named test database.

## Remaining product scope
Automatic WhatsApp delivery setup and delivery reconciliation, cross-device customer recovery, wallet integrations, deeper customer analytics, backups and production deployment/operational security testing. This phase implements the core browser-based stamp/reward product, not a finished production release. Review physical device camera behavior, HTTPS, and your own Atlas access before launch.
