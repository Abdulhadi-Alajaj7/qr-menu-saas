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
3. The shop QR opens `/card/:slug` on the customer’s phone. The customer explicitly creates a card, with no account or app. Scanning the same shop QR in the same browser restores the card via a cryptographically random private secret stored on that device. The database stores the secret hash, not the raw secret. The public QR and eight-digit manual code are separate from the private access secret. Customers can explicitly create a private recovery code and transfer the same card to another browser/device. The 8-digit cashier code is never accepted as recovery proof.
4. Merchant **Cashiers** → create a staff account with name and a unique login email. Share the generated password privately; the cashier signs in via `/login` and changes it first. Cashiers use `/cashier`; the owner can also use `/dashboard/cashier`. Disable/reset immediately invalidates previous staff sessions.
5. Cashier opens the camera (ZXing QR decoder; HTTPS or localhost and browser permission required), or enters the eight-digit code including leading zeros. Confirm one stamp for a visit. Once the target is reached, redeem the reward; the card resets to zero and the next cycle begins. Every operation is written transactionally with the employee, card, revision and time. Duplicate requests replay a receipt instead of applying the operation again, and stale revisions are rejected.
6. Owner overview, customers and activity show actual database counts and event history. Subscription expiry or suspension blocks new loyalty transactions server-side; existing customer cards remain readable with retained progress. Owners only see their own tenant and cashiers cannot access owner/admin endpoints.

New MongoDB collections: `loyalty_programs`, `loyalty_cards`, `loyalty_events`; cashier accounts use existing `users` and `refreshsessions`. Indexes/collections are initialized automatically. No database reset, migration with deletion, or admin re-creation is needed.

**Local QR warning:** a link containing localhost cannot open the development computer’s server on another phone. To test across physical devices use a reachable HTTPS deployment. The manual path works on local desktop; the camera must be tested on the actual device.

## Tests
`cd backend && npm test` and `cd frontend && npm test` (run `npx playwright install chromium` once). Frontend tests mock API responses. Backend pure/HTTP and real MongoDB integration tests validate the existing commercial system and complete loyalty flow, tenant isolation, duplicate/stale operations, reward state, password/session changes and expiry. Real DB tests run in GitHub Actions with an isolated local replica set. Only enable `LOYALTY_MONGO_INTEGRATION=true` with the documented localhost URI, never against a production or Atlas database. Each test creates and removes only a randomly named test database.

## Remaining product scope
Live WhatsApp Business onboarding, physical-device pilot, verified backup restoration, production deployment and operational security testing. This phase implements the core browser-based stamp/reward product, not a finished production release. Review physical device camera behavior, HTTPS, and your own Atlas access before launch.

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
Apple Wallet now has a separate signed-pass implementation (Phase 5 below).
Live sending and Google pass issuance require actual credentials and supported
devices; automated tests use a non-delivering provider fixture. CI uses
isolated disposable MongoDB databases, not the merchant's production database.


## Phase 5 — Apple Wallet and proximity

The merchant's **Marketing → Digital wallets** tab reports provider
configuration, signed Apple passes issued, prepared Google objects, pending
synchronization and actual Apple registration counts. Issuance is not proof
of installation. **Automatic messages** also includes an optional nearby
message for Apple Wallet and the shop coordinates. Google controls its own
proximity text, timing and distance. The platform never tracks customer GPS.

### Configure Apple Wallet

Apple requires a real [Pass Type ID certificate](https://developer.apple.com/help/account/capabilities/create-wallet-identifiers-and-certificates)
from your Apple Developer account. Apple Developer Program membership is
normally paid annually; no membership or certificate was provisioned by
this implementation. The existing browser loyalty card remains usable
without either wallet provider.

1. In Apple's developer portal, register a Pass Type ID belonging to your
   issuer account, generate a signing certificate using a CSR and obtain
   the matching private key and Apple WWDR intermediate certificate.
2. Export the certificate, key and intermediate as PEM files outside this
   repository. Apple certificate downloads in DER/ .cer format can be
   converted with `openssl x509 -inform DER -in certificate.cer -out certificate.pem`.
   Use the WWDR intermediate that issued your Pass Type ID certificate.
3. Generate the stable per-pass authorization secret once, locally:
   `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
   Back it up securely; changing it invalidates existing pass update tokens.
4. Configure the server (do not commit actual secrets):

```dotenv
APPLE_WALLET_ENABLED=true
APPLE_WALLET_PASS_TYPE_ID=pass.com.your-domain.vefa
APPLE_WALLET_TEAM_ID=YOURTEAMID
APPLE_WALLET_AUTH_SECRET=<generated secret>
WALLET_PUBLIC_ORIGIN=https://your-public-site.example
APPLE_WALLET_CERT_FILE=/secure/path/pass-cert.pem
APPLE_WALLET_KEY_FILE=/secure/path/pass-key.pem
APPLE_WALLET_WWDR_FILE=/secure/path/apple-wwdr.pem
# APPLE_WALLET_KEY_PASSPHRASE=... (only for encrypted keys)
```

The host's secret store may instead supply `APPLE_WALLET_CERT_PEM`,
`APPLE_WALLET_KEY_PEM`, `APPLE_WALLET_WWDR_PEM`. The HTTPS public origin
**must** forward `/api/v1/wallet/*` to the backend, including the native
PassKit endpoints; the backend needs outbound HTTPS/HTTP2 to
`api.push.apple.com`. Do not disable TLS or use APNs sandbox for passes.
Restart the backend. Both wallet providers are independently optional.

### Flow and privacy

- The customer requests their pass using the existing private card secret.
  The browser receives only a short-lived, hashed-download-ticket link
  (two minutes, at most three GETs, HEAD does not consume a use). This is a
  native server-issued `.pkpass`, not a fake web image or a blob download.
- The signed pass contains the card's QR, manual code, current stamps,
  snapshot reward, localized fields, brand color and configurable nearby
  text. The secret used for browser card recovery is never in the pass.
- Wallet uses the per-pass authentication token to register, retrieve and
  unregister the card via the Apple Web Service. Device identifiers are
  hashed; push tokens are private. Update tags are global, transactional
  monotonically increasing values. Cashier/branding/location mutations
  mark both provider bindings dirty in the existing business transaction.
- A durable Apple worker publishes updates and sends empty APNs refresh
  signals with the Pass Type certificate. Retries back off; unregistered
  or invalid devices are removed. A separate Google worker syncs provider
  objects. Expiry, suspension or disabled programs remove location
  relevance and mark passes inactive/voided. The cashier API is the
  authoritative check for stamps and rewards, even if a device is offline
  or a provider update is delayed.
- Apple may surface a nearby pass on the Lock Screen. Google requires
  supported device settings and precise/always-on location permission for
  Google Wallet. Neither platform promises notification timing. Apple
  pass refresh signals are not arbitrary marketing notifications; manual
  and automatic merchant campaigns still use permission-based Web Push.

### Activation verification checklist (physical devices, not simulated)

- Confirm first pass downloads from the public HTTPS domain in iPhone
  Safari, verifies with Apple and appears in Wallet. Check registration count.
- Scan the same card, add a stamp, wait for refresh, reach the reward, redeem;
  compare the pass with the cashier and browser. Verify the manual code.
- Walk near the configured shop with location/notification access enabled.
  Check a saved Google Wallet pass on Android as well.
- Disable automatic updates/delete the pass and verify registration and
  update behavior; test an expired merchant and renewal.
- Use an explicitly consenting test device for browser push. Do not use
  real customer data until these checks and merchant consent are complete.

Automated tests verify actual ZIP package and detached CMS signatures with
an ephemeral **test** certificate chain (not trusted by Apple), native
endpoint permissions, isolated MongoDB updates, APNs request structure with
a fake transport, and frontend download handoff. No production Apple/Google
credentials, live pushes, or phone acceptance are claimed by CI.

Official references:
[Build a pass](https://developer.apple.com/documentation/walletpasses/building-a-pass),
[Update passes](https://developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes),
[Apple location relevance](https://developer.apple.com/documentation/walletpasses/pass/locations-data.dictionary),
[Google nearby notifications](https://developers.google.com/wallet/retail/loyalty-cards/use-cases/trigger-push-notifications).

### Phase 6 — subscription reminder automation (Super Admin)

Open **Admin → Reminders** (`/admin/reminders`). Configure the lead time (1–14 days),
the expiration reminder window (1–90 days), the two reminder types, and approved template
names for Arabic (`ar`), Turkish (`tr`), and English (`en_US`). The default is
**paused** even when credentials are present. Manual WhatsApp links remain available
when automation is off, or for clearly failed/skipped attempts; manual messages are
not tracked as delivered. Automatic messages are separate from customer loyalty marketing.

Production setup (no credentials or live sends are required for tests):

1. Create/configure a WhatsApp Business Platform sender via
   [Meta's official guide](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/).
   The sender phone number ID is separate from the editable public support phone.
2. Set server-only variables `LOYALTY_REMINDERS_ENABLED=true`, `WHATSAPP_GRAPH_VERSION`
   (a supported version), `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`,
   `WHATSAPP_APP_SECRET`, and a long random `WHATSAPP_WEBHOOK_VERIFY_TOKEN`.
   Do not put them in frontend settings or GitHub.
3. Create and get approval for utility subscription reminders (before expiry and
   expired) in each language. Use exactly two positional body variables:
   merchant name and UTC expiry date (YYYY-MM-DD), no extra dynamic components.
   Record the approved names in Super Admin. The manual message text editor is
   separate and does not modify Meta-approved templates.
4. Deploy HTTPS and register callback `/api/v1/loyalty/whatsapp/webhook` with the
   verification token; subscribe to the WABA's `messages` webhook. The API verifies
   the signature on the exact raw POST body and binds statuses to the configured
   sender, recipient and message. See [Meta Webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/).
5. Verify credentials, approval and a test recipient with consent before activating
   the dashboard toggle. Meta usage charges may apply; this is not a free delivery guarantee.
   [Official pricing overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/).

One claim per account, subscription expiry and reminder type is stored in MongoDB
transactionally, together with the owner notice. The log survives renewals; old
legacy claims are respected. API acceptance is distinct from sent/delivered/read.
Out-of-order or duplicate callbacks cannot regress delivered/read states. Timeouts
and interrupted sends are reported as uncertain; they are not automatically retried
to avoid duplicate messages. On pause, no fresh sends are started; an already in-flight
provider request cannot be recalled. No automated retry or inbound conversation bot
is enabled. Manual fallback is not an automated send or proof of delivery.

### Phase 7 — customer recovery, merchant analytics and launch preparation

- On the customer card, create a **private recovery code** before replacing a
  phone. Save it safely (128 random bits, presented as 32 hex characters). Reopen
  the same shop QR on the new browser, select Restore existing card, and enter the
  code. No SMS, phone lookup or extra account is required. The database stores
  domain-separated hashes, not raw recovery codes. On success the old browser
  credential, recovery code and cashier QR/manual code are replaced atomically;
  previous points, reward terms, history and card ID are preserved. An interrupted
  transfer can safely replay the exact new credentials; the browser retains the
  pending transfer until it is confirmed. Keep the new recovery code safe.
  Installed Apple/Google Wallet passes remain linked separately; recovery is not
  a complete lost-device revocation mechanism. Without the previous browser or a
  private saved code, the card cannot be securely recovered.
- Merchant **Analytics** (`/dashboard/analytics`): 7/30/90 local calendar days
  (today is partial), actual recorded visits, redemptions, new cards, visiting
  cards and repeat rate. Repeat means at least two recorded visits in the selected
  period, not an estimate of unique humans. Daily data and raw numeric CSV are
  available; no revenue data is fabricated. The query is owner scoped and bounded.
- The application can serve its built frontend and API on a single HTTPS origin
  (`SERVE_FRONTEND=true`), without requiring a separate frontend hosting provider.
  See [DEPLOYMENT.md](DEPLOYMENT.md) for build/start, physical-device checklist,
  safe manual backup and operational constraints. This does not deploy anything
  or perform a backup against a live database.
