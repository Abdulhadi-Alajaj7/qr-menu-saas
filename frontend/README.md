# Frontend — design system and integration handoff

Branch 02 added the customer-facing landing page at `/` and keeps the interactive design studio at `/design-system`. The marketing demo and dashboard preview are **illustrative**, not a real restaurant or live dashboard. The landing page reads the public subscription-plan catalog when the backend is running; branch 03 implements real authentication and protected account workspaces; branch 04 adds the live restaurant owner dashboard and restaurant management; branch 05 adds live category and product management. The backend API remains the source of truth for authentication, tenant ownership, visibility, quotas and administration. See [the main API documentation](../README.md) for full request and response examples.

## Run locally

Use Node.js 22.12+ (Node 22 LTS recommended) or Node 24+.

```bash
cd frontend
npm ci
npm run dev
```

The dev server is explicitly configured to show `http://localhost:5173` and uses strict port 5173. The root URL now shows the landing page; open `http://localhost:5173/design-system` for component/motion exploration. The landing page and demo work without a database or environment file; starting the backend on port 5000 enables the live (provisional) plan catalog. If the API is unavailable, the page displays sample limits without inventing confirmed prices and offers a retry. For a production preview and the browser tests:

```bash
npm ci --prefix ../backend
npm run build
npm run test:install
npm test
```

The frontend CI job installs Chromium and tests the production build against the existing Express authentication service, using isolated in-memory auth, restaurant, menu and subscription repositories with a generated test secret. The fixture listens on 5051 and the production preview on 4173; tests do not read a real backend .env or contact Atlas. If a local Playwright download is unavailable, an installed compatible Chromium binary can be selected via `PLAYWRIGHT_CHROMIUM_EXECUTABLE`. Tests exercise Arabic, Turkish and English at 320, 390, 768 and 1440 CSS px, language persistence, RTL, the OS and in-app motion preferences, dialog keyboard behavior, field validation, simulated saving, color copying, accessibility scans, real registration/login/refresh/logout, role redirects, cookie rotation, cross-tab synchronization, simulated network/authorization errors, actual restaurant CRUD/archive, tenant isolation, quotas, status filtering, localized owner layouts and dialog accessibility, plus real category/product CRUD, translations, exact minor-unit pricing, pagination, archive recovery, quotas and cross-owner rejection.

## Visual system

The working wordmark is QR Menu, not a finalized commercial brand. The five brand colors are forest (#102D26), emerald (#167D62), mint (#D8F0E3), ivory (#F8F7F3) and honey (#E8AD57). The actual text, error, warning, focus, surface and border colors are semantic tokens in `src/design-system/tokens.css`; use these rather than hard-coding new brand colors. Tailwind CSS v4 exposes the brand tokens to utilities. Typography is locally bundled Manrope, Newsreader and Noto Sans Arabic; no third-party font requests occur at runtime. The default preview locale is Arabic and the preference is stored locally. All future localized copy should be keyed by locale; use logical CSS properties for RTL.

Use the shared Button, Field, Status, Skeleton, Dialog and Toast primitives, rather than styling one-off copies. Buttons have physical press response; errors are associated with inputs; native modal dialogs support Escape, focus containment and focus restoration. Preview save is simulated and does not send requests.

### Motion direction

- Feedback: 160ms; transitions: 320ms; entrance: 560ms. Standard easing: cubic-bezier(.22,1,.36,1). Spring interactions use stiffness 360, damping 28 and mass .7. See `src/design-system/motion.jsx`.
- Use short, purposeful opacity/transform choreography for entry, state change and button feedback. Avoid animating layout or blocking interaction for animation. The preview demonstrates staged dashboard entry and graph growth, confirmation cards, a temporary shimmer skeleton, and notification transitions.
- Respect both the OS reduced-motion setting and the user's persisted in-app preference. Neither information nor actions depend on motion. Do not override an OS reduced-motion request.
- The public menu can eventually inherit a restaurant's appearance settings while platform-level views retain this shared visual identity. The landing page is now implemented. API-driven auth is implemented. Actual dashboard analytics and the public restaurant-slug route begin in later branches.

## Landing page (branch 02)

- Responsive marketing experience with staged headline reveal, image and phone entrance, finite QR-scan sweep, pointer-responsive depth, staggered section reveals, scroll progress, interactive menu category transitions and FAQ accordion.
- Replay the hero animation with **Animasyonu yeniden oynat** (Turkish) / **Replay animation** (English). The footer preference and OS reduced-motion choice remain authoritative. The illustrative QR icon is not a scannable restaurant QR; the working demo can be opened by clicking the demo CTA.
- Generated original restaurant food photography is bundled as optimized WebP assets, with a smaller image used in the phone/menu preview. All fonts and imagery are self-hosted.
- The sample restaurant, dish descriptions and prices are fictional. The public plans API includes provisional demo amounts only, not actual commercial pricing or checkout. Sign-up and login are wired; purchases are not yet wired.
- React Router provides the landing, design-studio and friendly not-found routes; production static hosting must serve the SPA entry for frontend routes and forward `/api` to the backend.

## Integration architecture

- Use a same-origin `/api/v1` base path. In development, configure the frontend dev server to proxy `/api` to `http://localhost:5000`; at deployment, route `/api` to the backend using the same HTTPS origin as the SPA. There is intentionally no permissive cross-origin credential policy.
- The value of backend `PUBLIC_MENU_BASE_URL` is the frontend origin used to generate stable links and QR codes. The customer route is `/m/:slug`.
- Use separate experiences for the public marketing website, restaurant owner dashboard, public menu, and platform administrator dashboard. Navigation and permissions follow the current authenticated role; do not rely on frontend guards alone.
- Support Arabic (RTL), Turkish and English. Design for phones first in customer menus, and accessible desktop/mobile administration. No visual branding or commercial pricing is finalized here.

## Authentication (branch 03)

- Open `/login` or `/register`; the landing navigation exposes both. Run the existing backend on port 5000 in a separate terminal, with its configured MongoDB Atlas and JWT environment. No new frontend environment variables are required.
- Both forms use the existing forest/ivory palette, localized typography, staged visual entry, interactive buttons, password visibility and inline validation. All motion respects reduced-motion preferences. Password rules follow the backend (15–128 Unicode code points on registration).
- Owners are redirected to `/dashboard`; platform administrators to `/admin`. The owner workspace now includes live restaurant management; the admin workspace remains an authenticated account shell until its own branch.
- Redux Toolkit owns session state in memory; Axios uses a separate cookie transport and a protected same-origin client. Auth and workspace UI are loaded on demand. BroadcastChannel and Web Locks synchronize browser tabs when supported, without broadcasting credentials.
- No invented dashboard data, password-reset endpoint or public admin registration. On network failure, show an actionable message instead of claiming successful authentication or logout.

## Owner workspace (branch 04)

- `/dashboard` is the animated overview with real restaurant counts, effective plan, used capacity and available slots from the backend. `/dashboard/restaurants` lists the signed-in owner's restaurants with status filtering and server pagination; `/dashboard/account` verifies and displays the account. All routes require the owner role.
- Create restaurants, edit their profile and status, and archive only after confirmation. Creation explicitly requires a stable Latin-character slug and currency; edit forms read the latest restaurant and never send immutable slug/currency. The default menu language must be enabled.
- An active restaurant is not necessarily a published menu. Platform suspension is shown independently. Menu links displayed as text are future public URLs, not wired public-menu navigation yet.
- The server enforces quota and tenant ownership. The panel shows actual quota usage, clear loading/empty/error states and explicit conflict messages; it does not invent visits, sales or subscription prices. Category/product management is now implemented; publishing/QR, analytics and checkout follow in later branches.
- The existing backend environment is sufficient; no new frontend environment variables. Browser fixture exercises real Express routes with isolated auth, restaurant and subscription repositories.

## Menu management (branch 05)

- Open **Manage menu** on a restaurant card to access the protected `/dashboard/restaurants/:restaurantId/menu` workspace. Category and product lists use the real API, status/category filters and server pagination.
- Add, edit or archive categories and products. The editor retains Arabic, Turkish and English translations, validates at least one localized name, accepts minor-unit-exact prices in the restaurant currency, and handles product availability and sort order. Category archiving does not delete products; move them to an active category to restore eligibility for publication.
- Usage cards show the real plan limits. All writes require server authorization and respect quota/conflict responses. Images support external HTTPS URLs; existing managed images can be previewed with authenticated requests and preserved. Actual image uploading, appearance controls, publishing and QR delivery are later work.
- Responsive lists, cards and dialogs share the platform's visual/motion system and respect reduced-motion preferences. No new dependencies or frontend environment variables are needed.

## Auth state

1. `POST /api/v1/auth/register` with name, email and password creates an owner. `POST /api/v1/auth/login` accepts email and password for either role. Both return `{user, accessToken, expiresIn}` and an HttpOnly refresh cookie. Keep the access token in memory, not localStorage; the server controls privileges.
2. Protected calls send `Authorization: Bearer <accessToken>`. On reload, restore the session with a single `POST /api/v1/auth/refresh` request, JSON body `{}`, header `X-Requested-With: XMLHttpRequest`, and same-origin cookies. It rotates the refresh cookie.
3. For an expired/invalid access token on protected requests only, attempt refresh once, then retry with the new token. Coalesce simultaneous refresh requests, including across tabs when practical: replay of a consumed refresh cookie revokes its session. Never auto-refresh a failed login/register/refresh/logout or retry 403s.
4. `POST /api/v1/auth/logout` uses the same JSON/header convention (and current Bearer token if available), then clear memory state. Logout and suspension invalidate sessions on the server. A refresh rejected with 401 returns to unauthenticated state; temporary network/service failure shows a retryable unavailable state.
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
