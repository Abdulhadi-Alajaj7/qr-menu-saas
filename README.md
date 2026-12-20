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

Core models use timestamps and tenant-related indexes. MongoDB references and indexes do not enforce tenant isolation or category ownership by themselves. All future business queries must be scoped to an authorized restaurant and product mutations must verify that the selected category belongs to that restaurant. Restaurant-specific authorization, menu settings, subscriptions, media and remaining modules will be implemented in the next branches.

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
- Subscription limits, visual menu configuration, restaurant media and admin controls are planned for later branches.

`npm test` exercises the HTTP routes, authorization with two distinct owners, request validation, concurrent update conflicts, schema constraints, and the actual query filters constructed by the repository. The default suite uses in-memory persistence substitutes. Optionally run `npm run verify:restaurants` in a configured non-production local environment to verify real Atlas queries with two disposable owners/restaurants and remove only those test records afterward. Look for `RESTAURANT VERIFICATION PASSED`.
