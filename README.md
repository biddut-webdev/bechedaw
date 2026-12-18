# Bechedaw.com

Bechedaw.com is a full-stack community marketplace for buying and selling pre-owned goods in Bangladesh. It includes a Next.js App Router client, an Express + MongoDB API, role-based dashboards for buyers, sellers, and admins, a grounded Gemini shopping assistant, and SSLCommerz checkout.

## Live URL and submission credentials

- **Live URL:** Not yet deployed — supply the deployed client URL before submission.
- **Server repository:** Local Git repository only; no remote URL configured yet.
- **Client repository:** Optional; not published separately.

### Test credentials

No account credentials are committed to this repository and no seed accounts are bundled. Create accounts through registration for testing and supply the Admin email/password, live URL, and repository URLs privately with the submission. Never commit real `.env` files, passwords, or API keys.

## Key features

- Email/password registration and login with BetterAuth plus JWT-authenticated API requests, role checks, and ownership checks.
- Public home, browse, category, listing-detail, about, contact, terms, assistant, login, register, and custom 404/unauthorized pages.
- Buyer dashboard: overview, orders and order details, reviews, profile editing, become-seller application, checkout, and notifications.
- Seller dashboard: overview, listing management with image uploads, sales, purchases, profile, and shipment updates.
- Admin dashboard: overview, user/seller management, listing moderation and featured flags, category management, order/transaction views, review moderation, and seller-application review.
- Server-side search, category/price/condition/location filters, sorting, and pagination over MongoDB.
- Purchase and payment flow with server-derived order amounts, SSLCommerz checkout, server-side validation callbacks, payment history, and text receipts.
- Review eligibility/uniqueness rules and admin moderation.
- Grounded AI assistant backed by Gemini (backend-only key) with public-catalog recommendations.
- Shared feedback primitives: skeletons/spinners, toasts, confirmation dialogs, empty/error/retry states, notification bell, and responsive dashboard layout.

## Tech stack and npm packages

**Client (`client/package.json`):** `next`, `react`, `react-dom`, `better-auth`, `motion`; dev tools `typescript`, `tailwindcss`, `@tailwindcss/postcss`, `postcss`, `eslint`, `eslint-config-next`, `@types/node`, `@types/react`, `@types/react-dom`.

**Server (`server/package.json`):** `express`, `mongodb`, `better-auth`, `@better-auth/mongo-adapter`, `cors`, `dotenv`, `jose`; dev tools `typescript`, `eslint`, `typescript-eslint`, `@types/node`, `@types/express`, `@types/cors`.

## Local setup

Requires Node.js 22+ (Node.js 24 recommended), npm, and MongoDB.

```sh
npm run install:all
```

Copy `client/.env.example` to `client/.env.local` and `server/.env.example` to `server/.env`, then fill private values locally. `.env` files, build outputs, dependencies, private uploads, and logs are git-ignored.

Run independently:

```sh
npm run dev:client   # http://localhost:3000
npm run dev:server   # http://localhost:4000, health at /api/health
```

Build and run production locally:

```sh
npm run build:client
npm run build:server
npm --prefix client start
npm --prefix server start
```

## Environment configuration

**Client (`client/.env.local`)**

- `NEXT_PUBLIC_API_BASE_URL` — public API origin (no secrets).

**Server (`server/.env` or deployment environment)**

- `PORT` — API port (default `4000`).
- `CLIENT_ORIGIN` — allowed frontend origin; used by CORS, BetterAuth trusted origins, and payment redirects.
- `MONGODB_URI` — MongoDB connection URI.
- `BETTER_AUTH_URL` — API public origin, no path/query/fragment.
- `BETTER_AUTH_SECRET` — random secret of at least 32 characters.
- `API_PUBLIC_URL` — public API origin used for SSLCommerz callback URLs.
- `LISTING_IMAGE_DIR`, `SELLER_DOCUMENT_DIR` — persistent storage directories for listing images and private seller documents.
- `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_IS_LIVE` — SSLCommerz credentials and sandbox/live switch (`true` for live).
- `GEMINI_API_KEY`, `GEMINI_MODEL` — backend-only Gemini configuration (`gemini-2.5-flash` by default).

Production notes:

- Set `NODE_ENV=production`; BetterAuth then uses secure cross-site cookies, so serve the client and API over HTTPS and set `CLIENT_ORIGIN` and `BETTER_AUTH_URL` to the deployed origins.
- Mount persistent volumes for `LISTING_IMAGE_DIR` and `SELLER_DOCUMENT_DIR`; local disk in ephemeral hosts will lose uploads on redeploy.
- Keep `GEMINI_API_KEY`, MongoDB credentials, BetterAuth secret, and SSLCommerz credentials server-side only. Never prefix them with `NEXT_PUBLIC_`.
- SSLCommerz success/fail/cancel/IPN callbacks target `API_PUBLIC_URL`; verify the live store credentials and public callback reachability before enabling `SSLCOMMERZ_IS_LIVE=true`.
- The client and server are independently deployable. Configure client rewrites/redirects or hosting fallback so every App Router route directly loads/refreshes correctly.

## Verification

```sh
npm run typecheck:client
npm run lint:client
npm run build:client
npm run typecheck:server
npm run lint:server
npm run build:server
npm --prefix server run test:auth
```

`npm --prefix server run test:auth` builds the server and runs the integration/authorization tests against isolated MongoDB databases using `server/.env` (`MONGODB_URI`, `BETTER_AUTH_SECRET`). Payment tests use a local mock gateway; live SSLCommerz and live Gemini calls require real credentials and are not part of automated tests.
