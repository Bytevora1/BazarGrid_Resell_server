# BazarGrid Reseller Platform API

Backend-only TypeScript API for BazarGrid, built with Node.js 20+, Express, Prisma and PostgreSQL. All monetary values in API payloads and the database are **integer paisa** (`100 paisa = BDT 1`).

## Project structure

```text
prisma/
  migrations/                PostgreSQL migrations
  schema.prisma              Models, enums, relations and indexes
  seed.ts                    Admin, reseller, product and order development data
src/
  app.ts, server.ts          Express app and process entrypoint
  config/                    Environment configuration
  db/                        Prisma client
  jobs/                      Scheduled product sync
  lib/, middleware/          Shared errors, logging, auth, validation and sanitization
  modules/
    admin/                   Dashboard, reseller account management and settings
    auth/                    Customer/reseller registration and session lifecycle
    cart/                    Persistent carts and public-safe quote endpoint
    notifications/           In-app notifications and SMS provider interface
    orders/                  Checkout, stock reservation, status and courier adapter
    products/                Source adapter, sync and pricing DTOs
    wallet/                  Ledger, balance and withdrawal flows
tests/
  unit/                      Business rule tests
  integration/               PostgreSQL-backed API and privacy tests
```

## Run locally

1. Copy `.env.example` to `.env`. Change both JWT secrets and the admin password; keep `.env` private.
2. Start PostgreSQL, for example `docker compose up -d postgres`.
3. Run **`npm run dev:setup`**. This applies migrations, seeds development records, and starts the watch server. The API listens on `http://localhost:5000`; Swagger UI is at `http://localhost:5000/docs`.

Alternatively, run **`docker compose up --build`** to start PostgreSQL and the API together. Compose applies migrations and seeds demo records before the API starts. This compose setup is for local development; change all default passwords/secrets and configure TLS, backups and production database operations before deploying.

Other useful commands:

```sh
npm run dev                 # Start the API (database must already be migrated)
npm run dev:local           # Alias for npm run dev; uses .env
npm run build               # Generate Prisma client and compile TypeScript
npm start                   # Run compiled service
npm run db:migrate          # Create/apply a development migration
npm run db:deploy           # Apply committed migrations
npm run db:seed             # Seed local demo data
npm test                    # Unit tests and DB integration tests when enabled
npm run lint
```

The storefront's local platform-admin and reseller logins use the API on port 5000 and the `DATABASE_URL` from the backend `.env`. No backend `.env.local` is required; `npm run dev:local` is retained as an alias for `npm run dev`. Keep the frontend on port 3000. If a configured port is already occupied, stop the other process rather than switching to another port. Storefront product requests continue using the configured storefront API.

New reseller registrations are activated immediately and can sign in without admin approval. Run `npm run db:deploy` to activate reseller accounts that were pending before this change.

The seeded admin login is `ADMIN_EMAIL` / `ADMIN_PASSWORD` from the environment; `ADMIN_PHONE` must also be unique in the database. The two demo reseller accounts use `reseller1@bazargrid.local` and `reseller2@bazargrid.local`, password `Reseller123!`; both are active. These are development credentials only. Do not retain them in a deployed environment.

## Environment

See `.env.example` for the full list. Important settings:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection |
| `HOST`, `PORT` | Bind address and HTTP port; use `127.0.0.1` for local-only access |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Independent signing secrets; set strong random values |
| `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL_DAYS` | Access and rotating refresh-token lifetimes |
| `CORS_ORIGINS` | Comma-separated website origins |
| `PRODUCT_SOURCE` | `mock` (default) or `mohasagor` |
| `MOHASAGOR_API_URL` | Product listing endpoint URL |
| `MOHASAGOR_API_KEY`, `MOHASAGOR_API_SECRET` | Credentials supplied through environment only |
| `RESELLAPI_API_KEY` | Server-side API key for the ResellAPI catalog proxy and product sync |
| `PRODUCT_SYNC_MINUTES` | Initial scheduled sync interval; admin setting can override it at runtime |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_PHONE` | Seeded administrator login and unique phone |

Do not commit `.env` or paste active API credentials into source files. The credentials included in the original setup request should be rotated before use because they were disclosed in chat.

The public ResellAPI catalog proxy is available at `GET /api/v1/resellapi/products`. It supports `page`, `limit` (up to 100), `source`, `category`, `min_price`, `max_price`, `in_stock`, `search`, `sort` and `order`. Set `RESELLAPI_API_KEY` on the server; the browser never receives this credential. Requests are rate-limited and successful upstream responses are cached briefly. If the database is unavailable but this key is configured, the server starts in catalog-only mode; database-backed endpoints remain unavailable and `/health` reports `503`.

The reseller Products page also reads the selected supplier catalog directly for browsing. Manual and scheduled product sync imports products into BazarGrid's local catalog so existing shop/cart actions can use them. Select products in ResellAPI Dashboard → My Products and enable `dropshipper_price` (or `pricing.reseller_price`) under Field Visibility before syncing; the direct catalog preview remains available when those cost fields are hidden. ResellAPI v2.0.3 does not provide supplier order placement; imported products continue through BazarGrid's existing fulfillment flow.

## Connecting the real Product API

The integration is isolated behind `ProductSource` in `src/modules/products/source.ts`. Set `PRODUCT_SOURCE=mohasagor`, provide the endpoint URL and newly rotated credentials, and adjust `mapMohasagorProduct` if the provider's JSON differs. Since a URL and sample payload were not supplied, the adapter currently expects either a root array or `{ "data": [...] }`, and maps:

| Internal field | Provider fields accepted |
| --- | --- |
| source ID | `id` or `product_id` |
| title | `name` or `title` |
| wholesale/base price | `wholesale_price`, `base_price`, or `price` |
| retail price | `retail_price`, `suggested_retail_price`, or `price` |
| images | string or array of strings / `{ "url": "..." }` |
| category | `category_name` or `category` |
| stock | `stock` or `quantity` |
| variants | `variants` array |

Prices from the source are interpreted as BDT decimal amounts and converted to paisa. The adapter sends `X-API-KEY` and `X-API-SECRET` headers; confirm these names and the URL/signature requirements with the provider before enabling production sync. Manual sync is available to admins. Scheduled and manual runs upsert by `sourceId`, making repeated syncs safe.

## Security and pricing rules

- Public/customer product DTOs include only retail price (or an approved referral reseller's configured selling price). They never include base price, minimum price or profit.
- Reseller price and wallet endpoints require an authenticated, **approved** reseller. Admin DTOs are separate.
- Customer checkout responses, cart quotes, order detail and invoices use customer-safe serializers. Reseller orders are scoped to the current reseller; customers are scoped to their own user ID.
- Reseller wallets use immutable ledger entries and transactional balance updates. A delivery credits pending profit once; cancellation/return releases or reverses it once.
- Order stock checks and deductions are transactional. Send an `Idempotency-Key` header on order creation to safely retry the same request.
- Password reset delivery is a local console adapter in development. Production use must replace `PasswordResetDelivery` with a configured email provider; the default provider fails explicitly in production rather than pretending an email was sent.

## API endpoint list

All API routes are under `/api/v1`. Successful and failed API responses use `{ "success": boolean, "data": ..., "error": ... }`. Interactive docs and the machine-readable specification are at `/docs` and `/openapi.json`.

### Health and auth

| Method | Path | Access |
| --- | --- | --- |
| GET | `/health` | Public |
| POST | `/auth/register` | Public customer registration |
| POST | `/auth/register/reseller` | Public reseller application |
| POST | `/auth/login` | Public |
| POST | `/auth/admin/login` | Public; issues tokens only for an admin account |
| POST | `/auth/refresh` | Public; rotates refresh token |
| POST | `/auth/logout` | Authenticated |
| POST | `/auth/forgot-password` | Public |
| POST | `/auth/reset-password` | Public |
| GET, PATCH | `/auth/me` | Authenticated profile / payout detail |

### Products, referral and cart

| Method | Path | Access |
| --- | --- | --- |
| GET | `/products` | Public; search, category, price, stock, sorting, pagination, optional `ref` |
| GET | `/products/:slug` | Public; optional valid referral code |
| GET | `/products/ref/:code` | Public referral-code validation |
| POST | `/products/my-shop` | Approved reseller saves own selling price |
| POST | `/products/admin/sync` | Admin manual sync |
| GET | `/products/admin/source-health` | Admin |
| PATCH | `/products/admin/:id` | Admin price/visibility overrides |
| POST | `/cart/quote` | Public/customer-safe price quote |
| GET | `/cart` | Authenticated customer or approved reseller |
| POST | `/cart/items` | Authenticated customer or approved reseller |
| DELETE | `/cart/items/:productId` | Authenticated customer or approved reseller |
| POST | `/cart/checkout` | Authenticated customer checkout or reseller stock purchase; clears cart transactionally |

### Orders

| Method | Path | Access |
| --- | --- | --- |
| POST | `/orders/checkout` | Guest or signed-in website customer; optional `referralCode` |
| POST | `/orders/reseller` | Approved reseller dropship or stock purchase |
| GET | `/orders` | Own orders for customer/reseller; all orders for admin. Supports active-only, status and kind filters. |
| GET | `/orders/:id` | Owner or admin |
| GET | `/orders/:id/invoice` | Owner or admin; customer-safe invoice DTO |
| POST | `/orders/:id/cancel` | Owning reseller, pending orders only |
| PATCH | `/orders/:id/status` | Admin |

### Wallet, admin and notifications

| Method | Path | Access |
| --- | --- | --- |
| GET | `/wallet/me` | Approved reseller |
| GET | `/wallet/me/ledger` | Approved reseller |
| POST | `/wallet/me/withdrawals` | Approved reseller |
| GET | `/wallet/admin/withdrawals` | Admin |
| PATCH | `/wallet/admin/withdrawals/:id` | Admin approve/reject/mark paid |
| GET | `/admin/dashboard` | Admin |
| GET | `/admin/resellers` | Admin |
| GET | `/admin/resellers/:id/ledger` | Admin wallet balances and paginated transactions |
| PATCH | `/admin/resellers/:id/status` | Admin manage reseller access |
| DELETE | `/admin/resellers/:id` | Admin delete reseller (blocked when wallet or withdrawal history exists; orders are retained) |
| GET, PATCH | `/admin/settings` | Admin delivery charges, min withdrawal and sync interval |
| GET | `/admin/reseller-dashboard` | Approved reseller |
| GET | `/notifications` | Authenticated user |
| PATCH | `/notifications/:id/read` | Authenticated owner |

## Tests

`npm test` runs deterministic unit tests. PostgreSQL integration tests (registration, checkout, price privacy, cart/order/invoice responses and cross-reseller access) run when `TEST_DATABASE_URL` points to a dedicated migrated test database. Set it before running tests:

```sh
TEST_DATABASE_URL='postgresql://user:pass@localhost:5432/bazargrid_test?schema=public' npm run db:deploy
TEST_DATABASE_URL='postgresql://user:pass@localhost:5432/bazargrid_test?schema=public' npm test
```

Never point integration tests at production data.
