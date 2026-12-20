# QR Menu SaaS

Backend-first foundation. Frontend is intentionally empty for now (Git does not track empty directories).

## Backend setup

Requires Node.js >= 22.13.0. From the `backend` directory:

1. Run `npm ci` to install the locked dependencies.
2. Copy `.env.example` to `.env` if you have not created it already.
3. Set `MONGODB_URI` to your MongoDB Atlas connection string. Never commit the real URI or passwords.
4. The default database name is `qr_menu_saas`; optionally set `MONGODB_DB_NAME` explicitly. The app uses this database even if your connection string names another database. Use a dedicated development database, not an existing project's database.
5. In Atlas, allow your development IP address and grant the database user read/write access to the dedicated database.
6. Run `npm run dev`.

The server connects to MongoDB and initializes the foundational collections and indexes before listening. No existing collection is dropped and no seed data is inserted.

- `GET http://localhost:5000/api/v1/health` — HTTP liveness.
- `GET http://localhost:5000/api/v1/health/ready` — database readiness (HTTP 200 with `database: connected`, otherwise 503).

## Tests

Run `npm test` from `backend`. Tests cover HTTP responses, the readiness contract (including failed checks), config validation, model validation, and declared indexes without requiring Atlas credentials. To verify the actual Atlas connection and index initialization, start the server with your own local `.env` and check the readiness endpoint.

## Data model

- User: normalized unique email, password hash, owner/super-admin role. Authentication is not implemented yet.
- Restaurant: owner reference, global unique slug, currency, enabled/default locale.
- Category: restaurant reference, translated name, display order.
- Product: restaurant and category references, translated name/description, price in integer minor currency units (e.g. 2500 for 25.00 TRY), availability and display order.

Core models use timestamps and tenant-related indexes. MongoDB references and indexes do not enforce tenant isolation or category ownership by themselves. All future business queries must be scoped to an authorized restaurant and product mutations must verify that the selected category belongs to that restaurant. API authorization, menu settings, subscriptions, media and remaining modules will be implemented in the next branches.

Initial supported locales: Arabic, Turkish and English. Restaurants select their enabled languages. Currency is a three-letter code; validate the supported currency list and its minor units in the application layer.
