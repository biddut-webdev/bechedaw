# Bechedaw.com

Bechedaw.com is a full-stack community marketplace for buying and selling pre-owned goods in Bangladesh. It includes a Next.js App Router client, an Express + MongoDB API, role-based dashboards for buyers, sellers, and admins, a grounded Gemini shopping assistant, and Stripe Checkout payments with verified webhooks.

## Live URL and submission credentials

- **Live URL:** https://bechedaw-eight.vercel.app/
- **Server repository:** [https://github.com/biddut-webdev/bechedaw](https://github.com/biddut-webdev/bechedaw) (full-stack repository; server code is under `/server`)
- **Client repository:** `[PLACEHOLDER — optional; insert client GitHub repository URL if published separately]`

### Test credentials

Use the existing Admin, Buyer, and approved Seller test accounts for submission review. Their account emails and passwords are supplied privately with the submission and are intentionally not stored in this repository. Never commit real passwords or API keys:

| Role | Account | Password |
| --- | --- | --- |
| Admin | Existing Admin test account — `[PLACEHOLDER — email supplied privately]` | `[PLACEHOLDER — supplied privately]` |
| User (Buyer) | Existing Buyer test account — `[PLACEHOLDER — email supplied privately]` | `[PLACEHOLDER — supplied privately]` |
| Seller (Approved) | Existing approved Seller test account — `[PLACEHOLDER — email supplied privately]` | `[PLACEHOLDER — supplied privately]` |

## Key features

- Email/password registration and login with BetterAuth plus JWT-authenticated API requests, role checks, and ownership checks.
- Public home, browse, category, listing-detail, about, contact, terms, assistant, login, register, and custom 404/unauthorized pages.
- Buyer dashboard: overview, orders and order details, reviews, profile editing, become-seller application, checkout, wishlist, and notifications.
- Seller dashboard: overview, listing management with image uploads, sales, purchases, profile, and shipment updates.
- Admin dashboard: overview, user/seller management, listing moderation and featured flags, category management, order/transaction views, review moderation, and seller-application review.
- Server-side search, category/price/condition/location filters, sorting, and pagination over MongoDB.
- Purchase and payment flow with server-derived order amounts, non-positive amount rejection, Stripe's native minimum-charge errors, atomic listing-`sold` transitions (preventing duplicate purchases), Stripe Checkout sessions with idempotency keys, signature-verified Stripe webhooks, safe cancel-and-retry session expiration, server-side Checkout Session reconciliation when webhooks are delayed, payment history, and text receipts. The browser return URL never marks an order paid without backend verification.
- Review eligibility/uniqueness rules, admin moderation, and verified-review seller trust on listing details.
- Grounded AI assistant backed by Gemini (backend-only key) with public-catalog recommendations.
- Shared feedback primitives: skeletons/spinners, toasts, confirmation dialogs, empty/error/retry states, notification bell, and responsive dashboard layout.

## Tech stack and npm packages

**Client (`client/package.json`):** `next`, `react`, `react-dom`, `better-auth`, `motion`; dev tools `daisyui`, `typescript`, `tailwindcss`, `@tailwindcss/postcss`, `postcss`, `eslint`, `eslint-config-next`, `@types/node`, `@types/react`, `@types/react-dom`.

**Server (`server/package.json`):** `express`, `mongodb`, `better-auth`, `@better-auth/mongo-adapter`, `cors`, `dotenv`, `jose`, `stripe`; dev tools `typescript`, `eslint`, `typescript-eslint`, `@types/node`, `@types/express`, `@types/cors`.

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
- `CLIENT_ORIGIN` — allowed frontend origin; used by CORS, BetterAuth trusted origins, and Stripe Checkout success/cancel return URLs.
- `MONGODB_URI` — MongoDB connection URI.
- `BETTER_AUTH_URL` — API public origin, no path/query/fragment.
- `BETTER_AUTH_SECRET` — random secret of at least 32 characters.
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` - server-side Cloudinary credentials for private listing image storage. `CLOUDINARY_URL` (`cloudinary://<api_key>:<api_secret>@<cloud_name>`) is accepted as an alternative.
- `LISTING_IMAGE_DIR` - optional private local directory for listing images when Cloudinary is not configured outside production (default `server/private-listing-images`). Production requires Cloudinary credentials and fails closed with `503` when they are missing.
- `SELLER_DOCUMENT_DIR` - persistent storage directory for private seller application documents.
- `STRIPE_SECRET_KEY` — Stripe **Test Mode** secret API key (`sk_test_...` or `rk_test_...`) used to create Checkout Sessions server-side. Live keys are rejected.
- `STRIPE_WEBHOOK_SECRET` — signing secret (`whsec_...`) for the Stripe webhook endpoint, used to verify raw webhook payloads.
- `GEMINI_API_KEY`, `GEMINI_MODEL` — backend-only Gemini configuration (`gemini-2.5-flash` by default).

Production notes:

- Set `NODE_ENV=production`; BetterAuth then uses secure cross-site cookies, so serve the client and API over HTTPS and set `CLIENT_ORIGIN` and `BETTER_AUTH_URL` to the deployed origins.
- Listing images are uploaded server-side to Cloudinary as private assets (`type: private`), and MongoDB stores only the generated image references in `listings.images`; `/api/listings/images/:reference` serves an image only when an approved listing references it. In production, configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` (or `CLOUDINARY_URL`); this works on ephemeral/serverless hosts such as Vercel without local image writes, and listing image endpoints fail closed with `503` if production Cloudinary configuration is missing. In local/non-production development without Cloudinary configuration, images are stored privately in `LISTING_IMAGE_DIR` (default `server/private-listing-images`) and served through the same approved-listing-only proxy; legacy local files remain readable when Cloudinary is later configured.
- Mount a persistent volume for `SELLER_DOCUMENT_DIR`; local disk in ephemeral hosts will lose seller documents on redeploy.
- Keep `GEMINI_API_KEY`, MongoDB credentials, BetterAuth secret, Stripe keys/webhook secret, and Cloudinary credentials server-side only. Never prefix them with `NEXT_PUBLIC_`.
- Configure Stripe to send webhooks to `POST /api/payments/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, and `checkout.session.expired`, and set the endpoint's signing secret as `STRIPE_WEBHOOK_SECRET`. For local Test Mode testing, run `stripe listen --forward-to http://localhost:4000/api/payments/webhook` and copy the printed `whsec_...` secret into `server/.env`. The raw request body is verified before any payment or order state changes.
- Stripe Checkout success returns the buyer to the order page with `?payment=verification-pending`; cancellation returns with `?payment=cancel`. Both are display notices only: payment status is updated solely after backend verification via webhook or `POST /api/payments/orders/:orderId/reconcile`, and cancelled attempts can be expired safely via `POST /api/payments/orders/:orderId/cancel` for immediate retry.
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

`npm --prefix server run test:auth` builds the server and runs the integration/authorization tests against isolated MongoDB databases using `server/.env` (`MONGODB_URI`, `BETTER_AUTH_SECRET`). Payment tests mock Stripe Checkout API responses and send signed Stripe webhook payloads, and listing image tests mock signed Cloudinary upload/download/destroy requests or exercise the non-production local private-storage fallback with temporary directories, so they require no live Stripe or Cloudinary credentials. Live Stripe checkout/webhook calls, live Cloudinary storage calls, and live Gemini calls require real credentials and are not part of automated tests.
