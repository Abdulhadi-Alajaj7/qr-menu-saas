# Frontend implementation handoff

The frontend starts in the next phase. This directory is intentionally not a React application yet; the backend API is the source of truth for authentication, tenant ownership, visibility, quotas and administration. See [the main API documentation](../README.md) for full request and response examples.

## Integration architecture

- Use a same-origin `/api/v1` base path. In development, configure the frontend dev server to proxy `/api` to `http://localhost:5000`; at deployment, route `/api` to the backend using the same HTTPS origin as the SPA. There is intentionally no permissive cross-origin credential policy.
- The value of backend `PUBLIC_MENU_BASE_URL` is the frontend origin used to generate stable links and QR codes. The customer route is `/m/:slug`.
- Use separate experiences for the public marketing website, restaurant owner dashboard, public menu, and platform administrator dashboard. Navigation and permissions follow the current authenticated role; do not rely on frontend guards alone.
- Support Arabic (RTL), Turkish and English. Design for phones first in customer menus, and accessible desktop/mobile administration. No visual branding or commercial pricing is finalized here.

## Auth state

1. `POST /api/v1/auth/register` with name, email and password creates an owner. `POST /api/v1/auth/login` accepts email and password for either role. Both return `{user, accessToken, expiresIn}` and an HttpOnly refresh cookie. Keep the access token in memory, not localStorage; the server controls privileges.
2. Protected calls send `Authorization: Bearer <accessToken>`. On reload, restore the session with a single `POST /api/v1/auth/refresh` request, JSON body `{}`, header `X-Requested-With: XMLHttpRequest`, and same-origin cookies. It rotates the refresh cookie.
3. For an expired/invalid access token on protected requests only, attempt refresh once, then retry with the new token. Coalesce simultaneous refresh requests, including across tabs when practical: replay of a consumed refresh cookie revokes its session. Never auto-refresh a failed login/register/refresh/logout or retry 403s.
4. `POST /api/v1/auth/logout` uses the same JSON/header convention (and current Bearer token if available), then clear memory state. Logout and suspension invalidate sessions on the server. A failed refresh returns to unauthenticated state.
5. A 403 means insufficient role/permission or disabled action, not an expired token. Owner and admin routes are distinct. Create the first real administrator using `npm run admin:create` in the backend terminal, never via a public signup form.

## API wiring checklist

Paths here are relative to `/api/v1`.

| Context | Endpoints |
| --- | --- |
| Landing / pricing | GET /subscriptions/plans |
| Auth | POST /auth/register, /auth/login, /auth/refresh, /auth/logout; GET /auth/me |
| Owner restaurants | GET/POST /restaurants; GET/PATCH/DELETE /restaurants/:restaurantId |
| Owner menu | GET/POST /restaurants/:restaurantId/menu/categories and /products; GET/PATCH/DELETE individual IDs |
| Menu appearance | GET /restaurants/:restaurantId/publishing; PATCH /publishing/settings (relative to that restaurant); POST /publishing/publish and /publishing/unpublish; GET /publishing/qr (PNG) |
| Public menu | GET /public/menus/:slug?lang=ar, tr or en |
| Owner analytics | GET /restaurants/:restaurantId/analytics?days=30 (1–90 days, UTC) |
| Owner subscription | GET /subscriptions/me and /subscriptions/usage/:restaurantId; POST /subscriptions/mock-checkout and /subscriptions/cancel |
| Owner image uploads | PUT /restaurants/:restaurantId/media/logo, /media/cover, /media/products/:productId; GET /media; GET/DELETE /media/:assetId |
| Public managed image | GET /public/media/:assetId |
| Admin | GET /admin/overview, /admin/owners, /admin/owners/:ownerId, /admin/restaurants, /admin/restaurants/:restaurantId, /admin/audit; PATCH /admin/owners/:ownerId/status, /admin/owners/:ownerId/subscription, /admin/restaurants/:restaurantId/moderation |

## Data and UX details

- Use the IDs and stable slugs returned from the server, and the pagination metadata for lists. Tenant ownership is inferred from the signed session, never supplied by the client. IDs and currency/slug are not mutable.
- Store item prices as integer `priceMinor`. Format with the restaurant's ISO currency and locale using the currency's minor-unit precision (e.g. 2500 TRY minor units = 25.00 TRY). Preserve all translations from owner responses; public menus already return localized text with server-side fallback.
- Use raw JPEG/PNG/WebP File bytes and the matching Content-Type when uploading images, not FormData. For private previews fetch the returned `previewUrl` with Bearer auth and display a temporary blob URL. Public paths are relative to the API origin and only available while their exact attachment is visible; external HTTPS image URLs remain supported.
- Fetch QR PNG with Bearer auth and download as a blob. The QR links to the frontend's configured `/m/:slug`, not a JSON API endpoint.
- Show loading, empty, validation, failed and unauthorized states explicitly. Parse `{error:{code,message?}}`; use actionable localized messages. 409 may indicate quotas or conflicting edits; do not silently retry mutation conflicts. A 204 has no JSON body; 429 is rate limited. Respect `Retry-After` when present.
- Publication and image visibility follow restaurant status, platform moderation, owner status and menu settings. A public 404 should show a friendly menu-unavailable screen without revealing private data.
- Dashboard analytics count resolved GET menu requests, not unique visitors or individual QR scans. Use returned day/locale counts rather than invented data.
- The plan catalog currently has provisional demo amounts. Only show simulated checkout if `mockCheckoutEnabled` is true, and label it as a simulation. Keep an idempotency key for one logical checkout retry. Real payment is not implemented; a platform admin can grant entitlements manually.
- The admin must provide a reason when changing customer status, restaurant moderation or plan assignment. Suspension hides public content without destroying it; do not present it as deletion.
