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

## Phase 4 — merchant marketing and digital wallets

The merchant's **Marketing / Pazarlama / التسويق** page includes message
composition and preview, audiences (all opted-in devices, one stamp remaining,
reward ready, inactive), immediate or scheduled campaigns, cancellation and
delivery history. The merchant configures the three automatic reminders and
the shop's coordinates. No customer GPS is collected. The worker respects
consent, active subscription, enabled programs, a three-campaign/24-hour limit
and deduplicated automatic sends between 09:00–21:00 in the selected timezone.
"Accepted" means the push provider accepted the encrypted request, not a read
receipt. Cancel or opt-out stops future dispatches, not already handed-off
messages. Keep the backend running for scheduled sends.

### Activate real browser push

From `backend`, run `npm ci`, then `npm run push:keys` **once**. Copy the generated
public and private keys into your local/server `.env`:

```dotenv
LOYALTY_PUSH_ENABLED=true
VAPID_SUBJECT=mailto:your-real-support-email@example.com
VAPID_PUBLIC_KEY=<generated public key>
VAPID_PRIVATE_KEY=<generated private key>
```

Do not commit or share the private key; keep the same key pair across
deployments. Restart the backend. Customers must open their own card and
explicitly enable notifications. For local testing use localhost; for public
access HTTPS is required. On compatible iOS/iPadOS devices first add the web
app to the Home Screen and open it there. Push registration is per browser
and per merchant; disabling a merchant's messages does not disable other
merchants. This feature is separate from the Super Admin WhatsApp commercial
expiry reminders. See [Web Push](https://developer.mozilla.org/en-US/docs/Web/API/Push_API)
and [WebKit Home Screen Web Push](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).

### Google Wallet (optional, not enabled by default)

Create a Google Wallet issuer account, enable the API, invite a Google service
account as an issuer developer, and obtain the necessary production approval.
Configure these only on the backend:

```dotenv
GOOGLE_WALLET_ENABLED=true
GOOGLE_WALLET_ISSUER_ID=<issuer ID>
WALLET_PUBLIC_ORIGIN=https://your-public-site.example
GOOGLE_WALLET_SERVICE_ACCOUNT_FILE=/secure/path/to/service-account.json
```

Alternatively set `GOOGLE_WALLET_SERVICE_ACCOUNT_JSON` to the secret JSON using
your host's secret settings. The public HTTPS origin must serve the frontend,
icons and API through the same origin. Do not expose the service account in
the frontend. The customer can then request their Google Wallet pass, check
provider preparation status, and save the actual pass via a signed Google
link. The durable worker creates/updates the provider class and object,
syncing stamps, redemption, branding and location changes. Cashier actions
never wait on Google. If approval or credentials are missing the pass remains
pending; no mock pass is issued. Google controls the proximity radius, timing
and notification text; the customer's device permissions must allow it.

See [Google Wallet loyalty cards](https://developers.google.com/wallet/retail/loyalty-cards)
and [proximity notifications](https://developers.google.com/wallet/retail/loyalty-cards/use-cases/trigger-push-notifications).
The Apple Wallet unsigned field/location mapping is prepared, but Apple pass
signing, certificates, registration/update web service and APNs are **not
implemented/activated**. No Apple save button is presented.
See [Apple Wallet passes](https://developer.apple.com/documentation/walletpasses).

Live sending and Google pass issuance require actual credentials and supported
devices; automated tests use a non-delivering provider fixture. CI uses
isolated disposable MongoDB databases, not the merchant's production database.
