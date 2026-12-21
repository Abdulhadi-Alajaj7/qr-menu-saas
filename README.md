# QR Menu SaaS

Backend-first foundation. Frontend is intentionally empty for now (Git does not track empty directories).

## Backend setup

Requires Node.js >= 22.13.0. From the `backend` directory:

1. Run `npm ci` to install the locked dependencies.
2. Copy `.env.example` to `.env` if you have not created it already.
3. Set `MONGODB_URI` to your MongoDB Atlas connection string. Never commit the real URI or passwords.
4. The default database name is `qr_menu_saas`; optionally set `MONGODB_DB_NAME` explicitly. The app uses this database even if your connection string names another database. Use a dedicated development database, not an existing project's database.
5. In Atlas, allow your development IP address and grant the database user read/write access to the dedicated database.
6. Generate a local JWT signing secret (do not reuse or publish it):
   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```
   Copy the generated 64-character hex value into `JWT_ACCESS_SECRET` in `backend/.env`.
7. Run `npm run dev`.

The server connects to MongoDB and initializes the foundational collections and indexes before listening. No existing collection is dropped and no seed data is inserted.

- `GET http://localhost:5000/api/v1/health` — HTTP liveness.
- `GET http://localhost:5000/api/v1/health/ready` — database readiness (HTTP 200 with `database: connected`, otherwise 503).

## Tests

Run `npm test` from `backend`. Tests cover HTTP responses, the readiness contract (including failed checks), config validation, model validation, and declared indexes without requiring Atlas credentials. To verify the actual Atlas connection and index initialization, start the server with your own local `.env` and check the readiness endpoint.

## Data model

- User: normalized unique email, password hash, owner/super-admin role. Passwords are stored as salted scrypt hashes; ordinary registration always creates an owner.
- Restaurant: owner reference, global unique slug, currency, enabled/default locale.
- Category: restaurant reference, translated name, display order.
- Product: restaurant and category references, translated name/description, price in integer minor currency units (e.g. 2500 for 25.00 TRY), availability and display order.

Core models use timestamps and tenant-related indexes. MongoDB references and indexes do not enforce tenant isolation or category ownership by themselves. All future business queries must be scoped to an authorized restaurant and product mutations must verify that the selected category belongs to that restaurant. Restaurant-specific authorization, menu settings and subscription quotas are implemented; daily menu analytics, managed media and administrator controls are implemented.

Initial supported locales: Arabic, Turkish and English. Restaurants select their enabled languages. Currency is a three-letter code; validate the supported currency list and its minor units in the application layer.


## Authentication API

Base: `/api/v1/auth`. Access tokens are signed JWTs (15 minutes). Refresh tokens are opaque random credentials stored only in a host-only HttpOnly cookie, rotated on every successful refresh, and stored as hashes in MongoDB. Sessions expire seven days after login/registration and have a TTL index. Known reuse of a rotated refresh token revokes that login session. Protected routes check both the current user and session against MongoDB, so logout immediately invalidates the session's access tokens. This does not revoke other devices' sessions.

| Method | Path | Request / result |
| --- | --- | --- |
| POST | /register | JSON `{ name, email, password }`; 201 with user, accessToken, expiresIn and refresh cookie |
| POST | /login | JSON `{ email, password }`; 200 with user, accessToken, expiresIn and refresh cookie |
| GET | /me | Bearer access token; 200 with current user |
| POST | /refresh | JSON `{}`, refresh cookie, `X-Requested-With: XMLHttpRequest`; 200 with replacement access token and rotated cookie |
| POST | /logout | JSON `{}`, refresh cookie and/or Bearer access token, `X-Requested-With: XMLHttpRequest`; 204 and clears cookie |

Registration requires a 15–128 character password and rejects unexpected fields, including role. Privileged roles cannot be granted by public registration. Auth mutations require JSON; the cookie-based endpoints also require the non-simple request header for CSRF protection. Cookies use SameSite=Strict and are Secure in production. Keep the deployed frontend/API same-origin over HTTPS (use a development proxy); no cross-origin CORS grant is installed. Keep access tokens in memory, not browser localStorage. The frontend must serialize refresh attempts to avoid triggering the replay protection when requests race. When refresh fails, sign in again.

Credential and session endpoints have IP-based, in-process rate limits. Before multi-instance production deployment, use a shared rate-limit store and configure the trusted reverse proxy explicitly. Email verification, password reset and a privileged admin provisioning workflow are not included in this branch.

### Authentication verification with Atlas

In a development environment, with the local `.env` configured, run:

```sh
cd backend
npm ci
npm test
npm run verify:auth
```

The normal tests exercise the auth HTTP routes with an in-memory repository substitute. The opt-in real-database verification starts a local HTTP server on an ephemeral port and creates one randomly named disposable account in the configured database, verifies persistence, signup, login, refresh/replay protection, logout and the TTL index, then removes **only** the disposable account and its sessions. Do not run it against production. It reports `AUTH VERIFICATION PASSED` only if all checks and cleanup succeed. No secrets are printed.

## Restaurant management API

Base: `/api/v1/restaurants`. Send `Authorization: Bearer <accessToken>` for every request. Only authenticated owners can use these routes; super-admin operations belong to a separate future module.

| Method | Path | Request / result |
| --- | --- | --- |
| POST | / | JSON name, slug, currency; optional locale and contact fields; 201 restaurant |
| GET | / | Paginated list of the current owner's unarchived restaurants |
| GET | /:restaurantId | 200 with the owned restaurant |
| PATCH | /:restaurantId | JSON editable profile, locale or status fields; 200 updated restaurant |
| DELETE | /:restaurantId | 204 soft-archive the owned restaurant |

Example creation body:

```json
{
  "name": "City Café",
  "slug": "city-cafe",
  "currency": "TRY",
  "defaultLocale": "tr",
  "enabledLocales": ["tr", "ar", "en"],
  "description": "Fresh coffee and desserts",
  "phone": "+90 555 123 45 67",
  "address": "Konya"
}
```

- `slug` is case-normalized, globally unique, URL-safe and immutable; it stays reserved even after archival so printed QR URLs cannot be reassigned.
- `currency` is a supported three-letter currency code and is immutable after creation to preserve the meaning of future integer minor-unit prices.
- Optional editable profile fields are `name`, `description`, `phone`, `address`, `defaultLocale`, `enabledLocales`, and `status` (active/inactive). Send null or an empty string to clear optional contact/description fields. The default locale must be enabled.
- The list accepts `page` (1–1000), `limit` (1–50, default 20) and optional `status`. It returns `restaurants` and `pagination` with total/totalPages.
- Owner identity is obtained from verified authentication, not the body/query. Read, update, count and archive queries all include the authenticated owner and unarchived condition. Foreign, missing and archived restaurant IDs return the same 404; invalid role returns 403. Concurrent updates use a version guard; 409 means refresh the restaurant and retry.
- DELETE marks a restaurant inactive and archived; it does not erase data or permit slug reuse. Restore and permanent deletion are intentionally not exposed.
- Reusable `requireOwnedRestaurant` middleware establishes restaurant context for future menu routes. Category/product repositories must also include the verified restaurant ID in their queries. Public menu routes must exclude archived and inactive restaurants.
- Subscription limits and visual menu configuration are implemented separately; managed restaurant media and administrative controls are implemented.

`npm test` exercises the HTTP routes, authorization with two distinct owners, request validation, concurrent update conflicts, schema constraints, and the actual query filters constructed by the repository. The default suite uses in-memory persistence substitutes. Optionally run `npm run verify:restaurants` in a configured non-production local environment to verify real Atlas queries with two disposable owners/restaurants and remove only those test records afterward. Look for `RESTAURANT VERIFICATION PASSED`.

## Menu management API

Base: `/api/v1/restaurants/:restaurantId/menu`. Every route requires a Bearer access token for an owner of the specified unarchived restaurant. Category/product repositories additionally include the verified restaurant ID in every lookup, list, mutation and category-reference lookup.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | /categories | Create category |
| GET | /categories | List categories |
| GET | /categories/:categoryId | Retrieve category |
| PATCH | /categories/:categoryId | Edit translations, display order or active status |
| DELETE | /categories/:categoryId | Soft-archive category |
| POST | /products | Create product under a category of the same restaurant |
| GET | /products | List products |
| GET | /products/:productId | Retrieve product |
| PATCH | /products/:productId | Edit product or move to another category of the same restaurant |
| DELETE | /products/:productId | Soft-archive product |

Category creation example:

```json
{
  "name": { "ar": "مشروبات", "tr": "İçecekler", "en": "Drinks" },
  "isActive": true,
  "sortOrder": 0
}
```

Product creation example:

```json
{
  "categoryId": "REPLACE_WITH_YOUR_CATEGORY_ID",
  "name": { "ar": "شاي", "tr": "Çay", "en": "Tea" },
  "description": { "ar": "شاي ساخن", "en": "Hot tea" },
  "priceMinor": 2500,
  "imageUrl": "https://example.com/tea.jpg",
  "isAvailable": true,
  "sortOrder": 10
}
```

- Names require at least one nonempty translation; supported keys are ar, tr and en. PATCH objects merge individual translations: omitted keys are preserved, null or an empty string clears a translation. The final name must never be empty. A null description clears the entire optional description.
- The product price is an integer in the restaurant currency's minor units (2500 = 25.00 TRY). Do not convert to/from floating-point stored prices. Product responses include the restaurant currency. A zero-priced product is allowed.
- Product `imageUrl` is an optional HTTPS image reference; null removes it. The backend does not fetch external URLs. Managed upload/storage will be implemented separately.
- `sortOrder` is a nonnegative integer (0–100000); list results are sorted by it with ID as a deterministic tie-breaker. List queries accept page (1–1000) and limit (1–100, default 50); categories support `isActive=true/false`; products support `categoryId` and `isAvailable=true/false`.
- Optimistic version guards prevent concurrent edits from silently overwriting newer data. A 409 requires reload and retry.
- A category can be temporarily inactive or permanently archived through the owner API. Archiving a category does **not** erase or archive its products. Owner product responses contain `categoryName` and `categoryStatus` (active/inactive/archived/missing); owners can identify and reassign products in archived categories. New category assignments must point to an unarchived category of the same restaurant. A simultaneous category archive cannot expose a cross-tenant product, and the public menu must always exclude products under archived or inactive categories.
- Archived products cannot be edited or read via owner CRUD. No permanent delete or restore API exists in this phase.
- Public menu publishing, theme settings, QR generation and subscription quotas are implemented separately; managed image uploads are implemented separately. Owner management can prepare translations in all supported locales even when a locale is currently disabled for public visitors.

Default `npm test` covers route behavior using in-memory repositories, direct query-filter inspection, schema/update validation, cross-restaurant attacks and concurrent edits. Optional `npm run verify:menu` uses real Atlas in a configured development environment, creates two disposable owners and restaurants, checks persistence and tenant isolation, then removes only the test records. Expect `MENU VERIFICATION PASSED`.

## Menu publishing, appearance and QR codes

The owner's publishing API is `/api/v1/restaurants/:restaurantId/publishing`. All owner requests require a Bearer access token and verified restaurant ownership.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | / | Draft/published status, availability, stable public URL and appearance settings |
| PATCH | /settings | Partially update validated appearance and display settings |
| POST | /publish | JSON `{}`; publish if restaurant is active with an active category and available product |
| POST | /unpublish | JSON `{}`; disable public access |
| GET | /qr | Download a generated 512×512 PNG QR code for the stable public URL |

The optional development environment variable `PUBLIC_MENU_BASE_URL` defaults to `http://localhost:5173`; production requires the real HTTPS frontend origin, without a path, credentials, query or fragment. The stable share URL is `<PUBLIC_MENU_BASE_URL>/m/<restaurant-slug>`, never constructed from a request Host header. The React route will be implemented during frontend development; until then, the API below is usable but the QR's frontend destination is not deployed. A localhost link cannot be accessed from a different phone.

Example appearance update:

```json
{
  "template": "classic",
  "fontStyle": "serif",
  "primaryColor": "#1f2937",
  "accentColor": "#0f766e",
  "backgroundColor": "#ffffff",
  "textColor": "#111827",
  "logoUrl": "https://example.com/logo.png",
  "coverImageUrl": null,
  "showProductImages": true,
  "showDescriptions": true,
  "showPrices": true,
  "showUnavailableProducts": false
}
```

Supported templates: modern, classic, minimal; font styles: sans, serif. Colors must be six-digit hex values. Logos and covers are optional HTTPS image references (managed upload/storage remains separate). Defaults are supplied for pre-existing restaurants without settings. These settings describe appearance; the frontend will implement the actual visual layouts.

Public endpoint (no authentication):

```text
GET /api/v1/public/menus/:slug?lang=tr
```

The menu returns a public restaurant profile, selected locale, appearance settings, and ordered active categories containing visible products. Draft, inactive, archived and unknown restaurants all return 404. Archived categories/products are always excluded; unavailable products are hidden unless the owner enables their display. Empty categories are omitted. Price, description and product image values are null when the respective display setting is off. Only public fields are selected/serialized; owner identity, credentials and internal data do not appear. Each category and product query includes restaurant scope, and products must reference a visible category of that same restaurant.

If the requested supported language is not enabled, the restaurant's default language is used. Missing translations fall back to the default, then the first available supported translation. Unsupported or repeated language parameters return 400. Publication is idempotent; temporarily disabling a restaurant hides the menu, and activating it again restores prior publication status unless the owner unpublished it. The published menu reflects current saved edits without copying a separate snapshot. No shared caching is used, and a public per-IP rate limit is applied. Public response size is bounded at 100 active categories and 2000 visible products; larger menus return 409 instead of silently truncating. Subscription quotas are applied separately at owner resource creation.

In a configured development environment, `npm run verify:publishing` optionally verifies actual Atlas persistence with one disposable owner/restaurant and menu, checks publication, localization, public privacy, decodes the PNG to confirm the exact URL and verifies unpublish. It removes only disposable records afterward. Expect `PUBLISHING VERIFICATION PASSED`. The normal automated tests cover the HTTP flows with in-memory repositories, real QR generation/decoding, tenant query filters and schema update validation.

## Subscription plans and simulated billing

The initial catalog is defined in `backend/src/config/plans.js`. These are provisional limits and **demo amounts only**, not approved commercial prices.

| Plan | Restaurants per owner | Categories per restaurant | Products per restaurant | Demo monthly amount |
| --- | ---: | ---: | ---: | ---: |
| free | 1 | 5 | 20 | 0 TRY |
| basic | 3 | 20 | 100 | 199 TRY |
| pro | 10 | 100 | 1000 | 499 TRY |

Subscriptions belong to the verified owner account. A new owner without a paid subscription has free entitlement. Counts exclude archived records, but inactive restaurants/categories and unavailable products still consume their respective limits. Products retained under archived categories continue to count until individually archived. Quotas are enforced when creating resources through the API; older over-limit resources are never deleted, and existing public menus remain available after downgrading. Owners can edit and archive existing resources, but cannot increase usage until below the current limits or upgraded. This customer-friendly grandfathering policy and all plan limits are provisional.

Base: `/api/v1/subscriptions`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /plans | Public demo catalog and whether simulated checkout is enabled |
| GET | /me | Owner subscription state, effective plan and restaurant count |
| GET | /usage/:restaurantId | Owner-scoped category/product usage and limits |
| POST | /mock-checkout | Simulated checkout for a paid plan (development only) |
| POST | /cancel | JSON `{}`; mark end-of-period cancellation |

Example simulated checkout request (Bearer token required):

```json
{
  "planCode": "basic",
  "idempotencyKey": "unique-checkout-request-001"
}
```

The server determines the demo amount from the catalog. No card data, bank credentials, external payment API, or real charge is accepted. The response contains an explicitly simulated receipt. Every paid demo period lasts 30 days; same-plan renewal adds 30 days to an active period, while switching plans starts a new 30-day demo period immediately (no proration or refund). Idempotency keys are unique per owner, so a retry cannot activate or extend the subscription again. A reused key for a different plan returns 409. Cancellation preserves access to the paid plan through period end; mock billing has no automatic charges or renewal. Once the period ends the effective plan becomes free.

`MOCK_PAYMENTS_ENABLED` defaults to true during development/test and false in production. Production startup refuses to enable simulated checkout; real activation must later use a verified payment provider or authorized platform admin process. Persisted mock receipts are demonstration records only. Do not deploy development database records into production.

Quota-increasing writes and simulated payment changes are serialized per owner with a write to the unique Subscription record, then quota counts and resource creation/receipt update run in the same MongoDB transaction/session. This requires Atlas or another MongoDB replica set; standalone local MongoDB does not support the transaction path. There is no non-transactional bypass. Concurrent requests that exceed a quota return HTTP 409 with `PLAN_LIMIT_REACHED`. Subscription, user and business data remain tenant scoped; user input cannot set a payment amount or an owner ID.

The regular `npm test` suite uses in-memory persistence substitutes, tests competing quota requests and idempotency, and verifies explicit session propagation into MongoDB repository calls. The optional `npm run verify:subscriptions` uses real Atlas, tests concurrent quota requests and mock checkout, and removes only its disposable owner and related records. Run in non-production with mock payments enabled. Expect `SUBSCRIPTION VERIFICATION PASSED`. All prior opt-in verification scripts also clean disposable subscription records.

## Menu analytics

Each successfully resolved public menu GET request increments an aggregate counter for the verified restaurant, UTC calendar day and effective served locale (after language fallback). Counts are **menu requests / views, not unique visitors or QR scans**: manual refreshes, language changes that fetch again, crawlers and conditional or repeated GETs can count. Draft, unknown, inactive and archived menus, invalid queries, HEAD requests, QR image downloads and private owner endpoints do not count. No tracking cookie, visitor ID, IP address, user-agent, or individual view event is stored by this analytics module. The existing public menu rate limiter applies; these approximate counts are not suitable for billing or fraud-sensitive decisions.

MongoDB uses the unique compound index `{restaurantId, day, locale}` and atomic increments to avoid lost updates under concurrent requests (retry only a definite duplicate-key conflict). A TTL index on the UTC day expires aggregate records after 180 days; MongoDB TTL cleanup is asynchronous. Analytics writes are best-effort and short-timeout; a failure can undercount, but cannot prevent the menu from loading. Warnings contain no database error details and are rate-limited. An analytics read failure is returned as a server error, not misleading zero counts.

Owner endpoint (Bearer access token required):

```
GET /api/v1/restaurants/:restaurantId/analytics?days=30
```

The optional `days` parameter is an integer from 1 to 90, including today (default 30). The response contains:
- `range`: inclusive ISO dates `from`, `to`, number of days and timezone `UTC`.
- `totalViews`, `todayViews`: totals for the requested interval and current UTC day.
- `daily`: ordered records `{date, views}`, including zero-view dates.
- `byLocale`: records `{locale, views}` for all supported languages (`ar`, `tr`, `en`).

Ownership is resolved before reading any counters; cross-tenant, nonexistent and archived restaurants return the same 404. The endpoint remains available for an owned inactive/unpublished restaurant, preserves previously collected counts, and has no shared caching. Counts are available on all initial plan tiers, independent of subscription expiry. All days are UTC for consistency, not the visitor's local timezone. No additional environment variables or external analytics service are required.

Regular tests cover HTTP recording, language fallback, concurrent requests with an in-memory store, date boundaries, authorization, bounded ranges, failure isolation, and MongoDB query/index contracts. The optional existing `npm run verify:publishing` now also checks simultaneous first view counter writes, actual MongoDB persistence, historical analytics after unpublishing, exclusions, and cleans its disposable counters. Execute that integrated check only in a configured non-production Atlas database.

## Managed images

The initial storage adapter uses MongoDB: one optimized binary WebP document per product image, logo or cover slot. This persists across process restarts and multiple API instances on the same database, without another account or storage credential. It is intended for the MVP, not large-scale media delivery. Atlas storage limits still apply to the whole database, including all tenants and indexes. Migrate the adapter to durable object storage/CDN and review cost, backups and retention before scaling.

Owners can upload JPEG, PNG and WebP (static image, raw body, maximum 5 MiB and 12 megapixels). The API verifies the declared format, decodes with a bounded native image processor, auto-orients and re-encodes to WebP without copying original metadata. The largest side is capped at 512 px for logo, 1600 px for cover and 1200 px for products; further quality/size reduction is applied if needed to fit 256 KiB per image. Invalid, animated or unprocessable images are rejected. The server saves optimized bytes only. The provisional account-wide budget is 24 MiB of image bytes and 1,000 assets, on every plan, including assets whose targets are archived. These limits do not cap total platform storage; monitor cluster capacity. Uploads are rate-limited and at most two image decodes are processed concurrently per process.

Authenticated owner endpoints (Bearer access token):

| Method | Path | Effect |
| --- | --- | --- |
| PUT | /api/v1/restaurants/:restaurantId/media/logo | Upload/replace logo |
| PUT | /api/v1/restaurants/:restaurantId/media/cover | Upload/replace cover |
| PUT | /api/v1/restaurants/:restaurantId/media/products/:productId | Upload/replace existing product image |
| GET | /api/v1/media?page=1&limit=50 | Owner's image library and total storage usage |
| GET | /api/v1/media/:assetId | Private image preview |
| DELETE | /api/v1/media/:assetId | Delete owned image and clear its exact attachment, if still attached |
| GET | /api/v1/public/media/:assetId | Public WebP, only while attached to currently visible published menu |

Example browser upload: use `fetch('/api/v1/restaurants/' + restaurantId + '/media/logo', { method: 'PUT', headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': file.type }, body: file })`. Send the File itself, not multipart FormData or base64 JSON. The 201 response contains `image` with its ID, kind, restaurant/target ID, size, dimensions, MIME type, `imageUrl` and authenticated `previewUrl`. No raw binary or owner ID is included in metadata. The owner's existing menu and product endpoints return the server-generated relative `imageUrl` after attachment. Resolve relative API paths against the API origin (or use a same-origin frontend proxy), never the frontend URL unless it proxies the API. For draft previews, fetch `previewUrl` with Bearer auth and create an object URL from the response blob; revoke object URLs when no longer needed. Public images can be loaded with a normal image tag. Cross-origin API authentication configuration remains part of frontend integration.

The existing owner JSON endpoints continue to accept external HTTPS image URLs and null, but reject managed relative URLs and reserved public media URL paths. The upload action itself is the only way to attach a managed image. If an owner switches a URL to external/null via JSON, the old managed image stops being publicly served and stays in the owner's library until explicitly deleted or replaced; deletion checks the exact old reference so it cannot remove a newer attachment. Archived restaurants/products retain image data until the owner deletes it through the account-level image library. Upload replaces the previous slot atomically, removing its old binary; the new image receives a new ID. Owners may delete their own hidden/archived images to free storage.

All write-side storage/quota, attachment and replacement operations run in the same MongoDB transaction under the existing owner subscription lock, and scope the restaurant/target and image to the verified account. Public reads require the current matching image URL on a published, active, unarchived restaurant; product images additionally require the enabled display setting, unarchived visible product and active unarchived category from the same restaurant. Draft, detached, deleted, hidden and foreign private images return 404. A public image, like all public menu content, can be copied by anyone once published; this is access control, not DRM. Public/private image responses use no-store. Only the public WebP response permits cross-origin embedding.

No new ENV variable is required. Run `npm ci` after updating the backend because this branch adds the Sharp image processing dependency (native packages for supported Node.js platforms). Regular tests exercise real image decoding/re-encoding, content validation, HTTP authorization and visibility, simulated transaction rollback and quota contention, and repository scopes/session forwarding. The opt-in `npm run verify:publishing` additionally checks image upload, bytes persisted in Atlas, replacement, visibility and cleanup using disposable records; execute only in a configured non-production database.

## Platform administration

The existing login and session system is used for administrators. Public registration always creates an owner and cannot request a role. There is no HTTP administrator creation, role promotion, account deletion, password reset or admin suspension endpoint. An authorized operator with local database credentials must create a fresh (unused email) administrator account from a trusted interactive terminal in `backend`:

```bash
npm run admin:create
```

Enter the name, new email address, and a unique password of 15–128 characters twice when prompted. Password input is hidden, is not accepted as a CLI argument, and is never logged or written to ENV. Existing owner/admin emails are rejected rather than promoted or overwritten. Use the same normal `/api/v1/auth/login` endpoint afterward; the response's role is `super_admin`. No default credentials or new ENV variables are required. Protect database/operator access: anyone with write access to the database can change roles directly.

Base: `/api/v1/admin`. Every endpoint requires a valid access token and a current active `super_admin` role (not an untrusted role claim). Owner requests return 403 and anonymous requests 401. Admin API responses are no-store and rate-limited.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /overview | Owner, restaurant and active basic/pro subscription counts |
| GET | /owners | Paginated owners, status and effective subscription |
| GET | /owners/:ownerId | Owner detail and count of non-archived restaurants |
| PATCH | /owners/:ownerId/status | Set account status |
| PATCH | /owners/:ownerId/subscription | Assign manual plan entitlement |
| GET | /restaurants | Paginated restaurants with moderation and publication state |
| GET | /restaurants/:restaurantId | Restaurant metadata |
| PATCH | /restaurants/:restaurantId/moderation | Suspend or clear platform moderation |
| GET | /audit | Audit events |

Paginated lists use `page` (1–10000, default 1), `limit` (1–100, default 25) and return `pagination` with totals. Owner filters: `status=active|inactive`, `search` (literal case-insensitive name/email prefix, max 100 characters). Restaurant filters: `ownerId`, `status=active|inactive`, `moderation=normal|suspended`, `archived=true|false` (default false), `search` (name/slug prefix). Audit filters: `action=owner_status_changed|restaurant_moderation_changed|subscription_assigned`, optional `targetId`. Unknown query/body fields are rejected. Responses expose only selected metadata; hashes, session/token data, binary media and internal account lock values are not returned. Overview counts are live queries rather than a transactional snapshot; `restaurants.active` is the owner-controlled status and `markedPublished` means a publication timestamp is set (not necessarily publicly available); `moderated` is a separate flag. Active subscription counts measure non-expired plan assignments, not real revenue.

Mutations require a short reason (3–240 characters; never insert credentials or payment data):

```json
{"status":"inactive","reason":"Account review"}
```

An inactive owner cannot log in, refresh, or use an existing access token. Both status transitions revoke all existing sessions transactionally, so restoring an account requires fresh login. Their public menus and managed images become unavailable without deleting any records or publication timestamps. Restoring the owner makes previously published eligible menus available again. Requests already authorized or public responses already in flight may finish; cached/downloaded copies cannot be revoked. External image hosting is outside platform control. Super administrators cannot be changed by these owner-targeted endpoints.

```json
{"suspended":true,"reason":"Menu review"}
```

Restaurant moderation uses independent `platformSuspendedAt`, enforced by the public menu and managed image APIs as well as the publication action. The owner can adjust normal status and draft contents but cannot clear moderation through owner endpoints; publication is blocked while suspended. Clearing moderation restores a previously published eligible menu, unless the owner unpublished/archived it or is inactive. Archived restaurants are read-only in the admin module.

```json
{"planCode":"pro","days":30,"reason":"Manual entitlement"}
```

Manual assignment accepts a duration from 1 to 365 days for basic/pro and starts the period immediately (not an extension, refund or proration). Free omits `days` and takes effect immediately. `activationSource: "admin"` identifies a manual grant; mock payments use `"mock"`, and legacy records are inferred as free/mock. These are entitlements, not charges or receipts; production mock checkout remains disabled. Existing over-limit content remains intact according to the prior quota policy.

All state-changing admin operations persist a bounded before/after audit event with actor, target, action, reason and timestamp within the same MongoDB transaction, using the existing per-owner subscription lock. If audit persistence fails, the status, moderation, session revocations or plan assignment rolls back. No-op status/moderation requests return `changed: false` and do not create duplicate audit events. Manual assignments always record a new audit event; subscription audit target ID is the owner ID. Audit has no edit/delete HTTP route; it is an application-level record, not a tamper-proof external ledger. Establish an appropriate retention and access policy for the deployment.

The test suite covers permissions, operator provisioning, transaction rollback in the in-memory repository, public/menu/media suspension, old-token invalidation, manual grants, DTOs and MongoDB scope/session contracts. Optional `npm run verify:admin` runs the actual Atlas transaction paths with disposable uniquely named owner/admin accounts, menu and image; removes only these test records after finishing. Run it with a configured non-production database, and expect `ADMIN VERIFICATION PASSED`.

## Backend final verification and frontend handoff

Run from `backend` after installing dependencies:

```bash
npm ci
npm run verify:all
```

This single fail-fast command runs the database-independent automated suite plus all seven actual MongoDB checks: connection/readiness and declared indexes, authentication, restaurant isolation, menu CRUD, publication/QR/media/analytics, subscription transactions, and platform administration. It refuses `NODE_ENV=production`. The default database is the configured `MONGODB_DB_NAME` (up to 55 characters) plus `_verify`, using the same configured URI. Child test processes use a generated temporary JWT key, test mode and simulated payments; the actual `.env` is untouched. No payment is made. The database user needs privileges for the separate verification database and its indexes. Each live script creates uniquely named disposable records and removes only its own records, including on normal failure. Empty verification collections/indexes remain; the command never drops a database. If the database user is scoped only to your existing non-production development database, explicitly opt in to testing there with `npm run verify:all -- --configured-dev-db`. Never run this option against production data; interruption/cleanup failure can leave disposable test records.

The expected final line is `BACKEND VERIFICATION PASSED (8/8 stages)`. A failing stage exits nonzero with its label, never a connection string or token. Individual `verify:*` scripts remain available to diagnose a particular module. The server now checks that MongoDB supports logical sessions and transactions at startup; Atlas and replica sets/sharded deployments support the required operations. Standalone MongoDB is not supported. Health endpoints distinguish liveness from readiness and are never cached.

The GitHub Actions workflow, when enabled, uses a disposable local MongoDB replica set on the runner for this same verification; it requires no Atlas credentials. Use a same-origin frontend development proxy and HTTPS production reverse proxy rather than enabling unrestricted credentialed CORS. `TRUST_PROXY_HOPS` defaults to 0 and accepts 0–3: set it only if the API is reachable exclusively through exactly that many trusted proxies which sanitize forwarding headers. Otherwise leave 0. Do not expose an untrusted direct path to the API when trusting proxies. In-memory rate limits are per process; review a distributed limiter and deployment monitoring before multi-instance scaling.

See [frontend integration handoff](frontend/README.md) for the API wiring, auth/refresh flow, UX contracts and public menu route. Frontend application/design work is not included in this backend milestone.

Release boundaries: the MVP backend has no real payments, public production deployment, password recovery/email verification, externally tamper-proof audit ledger, distributed rate limits or scalable object-storage/CDN integration. These are deployment/commercial follow-ups, not claims of production readiness. Verify with your own non-production Atlas connection before production and review access, backup, TLS, metrics and storage capacity.
