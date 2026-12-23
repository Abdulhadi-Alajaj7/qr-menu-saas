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

## Tests
`cd backend && npm test` and `cd frontend && npm test` (run `npx playwright install chromium` once). Frontend tests mock API responses, backend unit and HTTP tests use memory stores. The real database integration test is separate and enabled in GitHub Actions with an isolated local MongoDB replica set. Run it only against the dedicated ephemeral local replica set: `LOYALTY_MONGO_INTEGRATION=true` with the documented localhost URI. It creates and removes only a randomly named test database. Never point tests at production.
 
## Remaining product scope
Actual merchant loyalty programs and customer web cards, tenant-scoped cashier accounts, unique QR/manual-code lookup, stamp/reward transactions, wallets, customer analytics and production delivery/webhook reconciliation. This foundation is not a finished purchasable loyalty service. Review and complete actual database/operational tests before production.
