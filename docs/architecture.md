# Bechedaw.com Architecture

**Basis:** `docs/assignment-audit.md` only. This is an implementation blueprint, not a second requirements list. Route names below are a proposed API organization for the audited capabilities; they do not create capabilities beyond those requirements. Where the audit marks a choice or behavior unresolved, it remains unresolved here.

## 1. System outline

```text
Browser
  └─ Next.js App Router (public pages, auth pages, three role dashboards)
       └─ BetterAuth session/JWT ────────────────┐
       └─ same-origin or configured API requests │
                                                  v
                                         Express API
                           ┌──────────────────────┼───────────────────┐
                           v                      v                   v
                       MongoDB             Payment gateway       AI provider
                        7 specified domain  Stripe Checkout      Gemini default
                        collections         (selected)            or suitable provider
```

Keep frontend and Express backend as separately deployable applications (the submission requires client/server repositories and production behavior; R009–R021, R267–R270). Configure the frontend API origin and backend CORS allowlist through environment variables. The browser never receives database credentials, payment secrets, or AI keys (R011–R012, R225–R227).

## 2. Frontend structure (Next.js App Router)

```text
client/
  app/
    layout.tsx                       # root metadata/styles/providers
    (public)/
      layout.tsx                     # responsive navbar + footer
      page.tsx                       # home
      browse/page.tsx                # browse/search listings
      listings/[id]/page.tsx         # listing details
      categories/page.tsx            # category browsing
      categories/[id]/page.tsx       # category results
      about/page.tsx
      contact/page.tsx
      terms/page.tsx                  # footer Terms destination
    (auth)/
      layout.tsx
      login/page.tsx
      register/page.tsx
    dashboard/
      layout.tsx                     # authenticated dashboard shell
      user/
        layout.tsx                   # user role guard/navigation
        page.tsx
        wishlist/page.tsx             # wishlist view; baseline actions bounded by A11
        orders/page.tsx
        orders/[id]/page.tsx
        reviews/page.tsx
        become-seller/page.tsx
        profile/page.tsx
      seller/
        layout.tsx                   # approved seller guard; pending status view
        page.tsx
        listings/page.tsx
        listings/create/page.tsx
        listings/[id]/edit/page.tsx
        sales/page.tsx
        purchases/page.tsx
        purchases/[id]/page.tsx        # seller-as-buyer order detail; reuse buyer order-detail component/actions
        profile/page.tsx
      admin/
        layout.tsx                   # admin role guard/navigation
        page.tsx                      # dashboard overview and profile header section
        users/page.tsx
        sellers/page.tsx
        listings/page.tsx
        categories/page.tsx
        orders/page.tsx
        transactions/page.tsx
        reviews/page.tsx
    unauthorized/page.tsx
    not-found.tsx
  components/
    navigation/                      # navbar, footer, responsive menu
    listings/                        # cards, listing details, search controls
    forms/                           # shared form fields/validation feedback
    dashboard/                       # sidebar, header, cards, tables, charts
    feedback/                        # loading, empty, error, toast, confirm dialog
    assistant/                       # chat interface component and loading/error display
  features/                          # role/module-specific UI and request functions
    auth/ buyer/ seller/ admin/ listings/ orders/ payments/ reviews/ assistant/
  lib/                               # API client, BetterAuth client, environment-safe config
  types/
```

Route groups `(public)` and `(auth)` are organizational only; URLs remain the required public URLs. Use the audited exact dashboard paths (`/dashboard/user`, `/dashboard/seller`, `/dashboard/admin` and children; R111–R192). `Become a Seller` is available at `/dashboard/user/become-seller` for an existing user (R131–R133, R280). Pending sellers see a status page instead of seller dashboard content (R136).

Layouts may redirect/render the unauthorized page for navigation experience, but **Express authorization is authoritative**. Keep session restoration in the auth provider so refreshing private routes retains the signed-in user (R019, R051, R071–R075). Implement loading/error/empty states and responsive controls in shared components (R287–R332). Avoid embedding secrets in browser-exposed `NEXT_PUBLIC_*` configuration (R011, R225).

### Component ownership

- `navigation`: public links, search control, profile dropdown, role dashboard link, seller-only listings link, mobile menu and footer (R034–R049).
- `listings`: cards/details/category/search UI; data comes from backend API (R081–R092, R228–R236).
- `home`: how-it-works, category/benefit sections, seller CTA, motion and testimonials dynamically shown only if available (R093–R108). No testimonial collection or seed data is specified.
- `dashboard`: role-specific nav and pages, responsive tables, stats/charts, profile sections (including Admin header; no Admin profile-edit page is specified), and confirmation dialogs (R109–R110, R137–R192, R328–R332).
- `forms`: registration, application, listing, profile and checkout forms; frontend validation mirrors server validation (R053–R060, R066, R146, R195, R296–R300).
- `feedback`: skeleton/spinner, toasts, API errors, empty states and home-return action (R287–R307, R331).
- `assistant`: conversational UI component; the assignment does not prescribe a dedicated URL, and provider calls go through Express (R215–R227).

Shared UI constraints: use consistent typography, spacing, button styles, radius and shadows; maintain contrast, alignment, equal card/image dimensions and responsive grids; use relevant high-quality imagery, restrained animation/gradients, and interaction feedback. Keep the X mark in the footer and dashboard tables/cards/navigation usable across breakpoints (R013–R014, R311–R323, R308–R310).

### Wishlist and contact-page boundaries

- The buyer dashboard must display wishlist count (R113), and `users.wishlist` stores listing IDs (R023). The audit records save/view/buy language under R274 and explicitly flags baseline wishlist actions/routes as ambiguous in A11. `/dashboard/user/wishlist` is therefore the minimal candidate view for those IDs, not an assertion that extra baseline actions are settled. See the conditional API entries below; confirm A11 before treating mutations as mandatory. Price-drop notifications remain optional (R274).
- The assignment requires a Contact Page and footer contact information (R050, R047), but no Contact form fields, submission workflow, or backend contact endpoint. The page may present the specified contact information; no submission API is in scope unless clarified.

## 3. Backend structure (Express modular pattern)

```text
server/
  src/
    app.ts                           # middleware, route mounting, 404/error handlers
    server.ts                        # listen/startup
    config/
      env.ts                         # validate required environment values
      mongodb.ts                     # MongoDB client/database connection
      cors.ts                        # allowed frontend origin(s)
      auth.ts                        # BetterAuth + MongoDB adapter configuration
    middleware/
      authenticate.ts                # BetterAuth-compatible JWT/session verification
      authorizeRole.ts               # admin/user/seller checks; approved-seller check
      authorizeOwner.ts              # user/seller resource ownership checks
      validate.ts                    # request validation boundary
      errorHandler.ts                # normalized API errors
    modules/
      users/       {routes,controller,service,repository,validation}
      sellerApplications/ {routes,controller,service,repository,validation}
      categories/  {routes,controller,service,repository,validation}
      listings/    {routes,controller,service,repository,validation}
      orders/      {routes,controller,service,repository,validation}
      payments/    {routes,controller,service,repository,validation}
      reviews/     {routes,controller,service,repository,validation}
      analytics/   {routes,controller,service}
      assistant/   {routes,controller,service}
      notifications/ {event dispatcher only; no persistence schema specified}
    shared/
      errors/      {AppError, error codes}
      http/        {response helpers}
      validation/  {shared validation helpers}
```

Each module follows: **router** binds method/path and middleware → **controller** maps HTTP request/response → **service** enforces business rules and coordinates modules → **repository** performs MongoDB operations. Controllers do not own business rules. Analytics use MongoDB aggregation pipelines with the required `$match`, `$group`, `$project`, `$lookup`, and `$sort` operators (R163, R245–R253). Payment and AI provider calls are isolated behind their respective services. A notification event dispatcher may be invoked after required business events, but delivery channel and persistence are unresolved in A17; it implies no notifications collection or particular realtime/email system.

### Error handling

- Validate request shape and role/ownership before business operations (R072–R075, R243–R244, R296).
- Services throw a shared typed application error; final Express error middleware maps validation, authentication, authorization, not-found, conflict, provider and unexpected failures to consistent HTTP statuses and safe messages (R294, R302).
- Never return secrets, raw credentials, or unsafe gateway data in error responses (R012, R225–R227, A20).
- Keep a not-found API handler distinct from the frontend 404 and unauthorized pages (R292–R295).

## 4. MongoDB model — exactly seven specified collections

There are **seven specified application collections below**. The audit records that the assignment claims eight and numbers collections 1–6 and 8 (A01); no eighth application collection or fields are invented here. BetterAuth’s MongoDB adapter may require auth persistence beyond the domain schema; whether it can map to `users` or creates adapter-managed collections must be confirmed against the chosen BetterAuth version before implementation. This is unresolved under A01, not an implicit eighth domain collection. Store ObjectId references for the named ID relationships unless adapter mapping requires another identifier type; align referenced IDs consistently. The assignment does not specify exact BSON types.

| Collection | Fields exactly specified by audit | Relationships / constraints |
|---|---|---|
| `users` | `_id, name, email, password, profileImage, phone, address, role, sellerStatus, businessName, businessDescription, isBanned, wishlist[], createdAt, updatedAt` | `role`: `admin \| user \| seller`; `sellerStatus`: `pending \| approved \| rejected`, relevant only for sellers. Wishlist contains listing IDs. Email unique. Seller capabilities require approved status. (R023, R030–R031, R058) |
| `categories` | `_id, name, description, image, isActive, createdAt` | Referenced by `listings.categoryId`. Cannot delete while listings reference it. (R024, R180–R182) |
| `listings` | `_id, title, description, images[], price, categoryId, condition, location, sellerId, status, isFeatured, views, createdAt, updatedAt` | `condition`: `new \| like-new \| used \| refurbished`; `status`: `pending \| approved \| rejected \| sold \| active`. `categoryId` → category; `sellerId` → user. Approval required before public visibility. Approved/active relationship unresolved (A02). (R025, R032, R281) |
| `orders` | `_id, buyerId, sellerId, listingId, amount, status, paymentStatus, shippingAddress, createdAt, updatedAt` | `buyerId`/`sellerId` → users; `listingId` → listing. `status`: `pending \| confirmed \| shipped \| delivered \| cancelled \| refunded`; `paymentStatus`: `unpaid \| paid \| failed \| refunded`, separate from order status. Transition/refund details unresolved (A03, A05). (R026, R032, R282–R283) |
| `payments` | `_id, orderId, transactionId, amount, method, status, gatewayResponse, createdAt` | `orderId` → order. `transactionId` unique. `status`: `pending \| paid \| failed \| refunded`. Prevent duplicate processing and multiple successful payments per order. (R027, R199, R205–R214) |
| `reviews` | `_id, orderId, reviewerId, sellerId, listingId, rating, comment, createdAt` | `orderId` unique; rating 1–5. References order, reviewer/user, seller/user, listing. Only delivered order may be reviewed; at most one per order. (R028, R032, R129–R130, R284) |
| `sellerApplications` | `_id, userId, businessName, businessDescription, nidOrDocument, status, reviewedBy, reviewedAt, createdAt` | `userId` → user; `reviewedBy` → admin user. `status`: `pending \| approved \| rejected`. Approval/rejection synchronizes user role/status as specified; rejected upgrade stays user. (R029, R033, R067–R070) |

### Indexes and database constraints

The audit explicitly requires unique `users.email`, `payments.transactionId`, and `reviews.orderId`; MongoDB’s automatic unique `_id` index also applies. The implementation additionally uses a unique partial `payments.orderId` index for pending and paid attempts, plus a unique partial `orders.listingId` index for paid orders, to enforce payment idempotency and one successful purchase per listing. These are implementation invariants, not extra domain collections or schema fields. Add unrelated query-performance indexes only after profiling. Enforce the listed enum values, rating bounds, no-category-delete-with-listings, review eligibility, and ownership in server-side service logic. Some invariants span documents and require conditional writes/transactions as supported by the selected MongoDB deployment (R023–R032, R058, R129–R130, R182, R208, R214, R286). Exact cascade behavior and soft-delete strategy are unspecified (R145; A08).

**Unresolved data decisions:** eighth collection (A01); approved vs active statuses (A02); seller delivery responsibility and refund status flow (A03, A05); account verification/suspension representation (A09–A10); trust-score calculation/display (A21); no invented fields or collections until clarified.

## 5. Authentication and authorization

1. Configure BetterAuth with its MongoDB adapter. The adapter’s auth persistence/schema mapping must be verified for the selected BetterAuth version; the audit specifies a `users` collection but does not define BetterAuth’s internal model mapping. Reconcile any adapter-managed persistence with A01 before implementation; do not silently add a domain collection (R023, R052, R259–R260).
2. BetterAuth owns registration/login/session/logout and token creation. Registration server-side assigns `role=user` for Buy and `role=seller, sellerStatus=pending` for Sell; do not trust a submitted role value outside the allowed selection (R053–R065). Passwords must be processed and stored only in BetterAuth’s secure hashed credential representation—never plaintext. The audit lists a `password` field but does not define its mapping to BetterAuth’s persisted model; resolve that with the adapter schema without adding undocumented application fields (R023, R053, R059; A01).
   The Sell registration flow must enter Admin seller review (R055–R056, R068); the assignment also defines `sellerApplications` for seller registration requests (R029, R033). Registration does not specify business/document fields for that request, so use only defined/supplied fields and resolve missing application-field semantics under A06 rather than inventing form inputs or values.
3. Configure the BetterAuth JWT integration/plugin documented for the selected BetterAuth version. The frontend obtains and sends the appropriate signed token on protected Express requests using that version’s documented client contract. Express verifies signature and token validity using the documented BetterAuth-compatible verification contract/key material, rejects invalid/expired tokens, then resolves the authoritative user and role/status before authorization. Do not merely decode JWT claims, invent a token endpoint/header format, or hard-code an unsupported verification API; pin those details to the chosen version’s BetterAuth JWT documentation during implementation (R237–R244; source documentation reference in R239’s audited section).
4. Role middleware gates Admin/User/Seller endpoints; seller middleware additionally requires `sellerStatus=approved`. Ownership middleware compares the authenticated principal with `buyerId`, `sellerId`, listing owner, application owner, or profile owner as appropriate. Admin access is granted only to admin role (R071–R075, R241–R244, R278).
5. Deny access server-side regardless of route/payload edits. Banned/suspended behavior should use the specified account state only after clarification where suspension is concerned (R167, R173, R285; A09). Preserve sessions through reload and private-route refresh (R019, R064).
6. Become-seller approval transaction updates the application review fields and user role/status; rejection keeps existing upgrade applicant as user and emits required notification. Direct seller-registration rejection semantics and admin-promotion behavior remain unresolved (R066–R070, R168, R172; A06–A07).

## 6. API endpoint plan

Base path: `/api`. JSON request/response conventions; identifiers are opaque MongoDB IDs. `Public` means no authenticated role; “Own” means the authenticated user/seller’s resource after ownership middleware; `Approved Seller` includes Seller role plus approved sellerStatus. BetterAuth’s own auth endpoints are mounted/configured per BetterAuth and are **not invented here**. The endpoint plan covers mandatory capabilities; optional email/messaging/PDF/wishlist-price-drop extensions are omitted unless selected.

| Module and route | Method | Access | Required purpose / audit trace |
|---|---|---|---|
| `/api/categories` | GET | Public | Browse active categories (R035, R098). |
| `/api/admin/categories` | GET | Admin | List **all** categories, including inactive categories, for category management (R180–R181). Public category browsing remains active-only at `GET /api/categories`. |
| `/api/categories/:categoryId` | GET | Public | Category detail/results (R050, R098). |
| `/api/listings` | GET | Public | Listing browse, title/description search, category/price/condition/location filters, price/newest/views sorting and backend pagination; only publicly approved listings (R081, R228–R236, R281; A02). |
| `/api/listings/:listingId` | GET | Public | Listing details for the listing details page (R050, R082–R090). Only an approved listing in an active category is returned; each successful public detail read atomically increments `views` by 1 and returns the updated public `views` value used by the popularity sort (R234). Missing, non-approved, or inactive-category listings return `404` without incrementing. |
| `/api/seller/listings` | GET | Approved Seller | Return **all listings owned by the authenticated seller**, across their required statuses (pending, approved, rejected, sold, active). Include title, price, status, views, and created date (R142–R143; statuses from R025). Scope the query using the authenticated principal’s seller ID; do not accept a request `sellerId` as authorization authority. |
| `/api/seller/listings/:listingId` | GET | Approved Seller (owner only) | Return the authenticated seller’s own listing, including non-public/pending/rejected details needed to load `/dashboard/seller/listings/[id]/edit`. Query by listing ID **and** authenticated seller identity; never expose non-public details through the public listing read endpoint (R142, R148; R147, R281). |
| `/api/categories` | POST | Admin | Create category (R180–R181). |
| `/api/categories/:categoryId` | PATCH | Admin | Update category (R180–R181). |
| `/api/categories/:categoryId` | DELETE | Admin | Delete only if no listing references it (R182). |
| `/api/listings` | POST | Approved Seller | Create own listing with pending status (R146–R147, R242). |
| `/api/listings/:listingId` | PATCH | Approved Seller (owner only) | Edit own listing details and images (R148); edits are conservatively rejected for listings with confirmed orders pending A08 clarification (R149). Resolve owner from authenticated principal, not request-supplied sellerId. |
| `/api/listings/:listingId` | DELETE | Approved Seller (owner only) / Admin | Delete/remove while preserving historical order records; exact deletion strategy unresolved (R144–R145, R179; A08). Resolve seller ownership from authenticated principal, not request-supplied sellerId. |
| `/api/admin/listings` | GET | Admin | List/search/filter/sort all listings (R175–R176). |
| `/api/admin/listings/:listingId/decision` | PATCH | Admin | Approve/reject pending listing (R177, R303). |
| `/api/admin/listings/:listingId/featured` | PATCH | Admin | Feature/unfeature listing (R178). |
| `/api/users/me` | GET | User / Seller | Read own profile (R134, R155). Admin profile display is in the dashboard header (R328); no Admin profile endpoint is specified. |
| `/api/users/me` | PATCH | User / Seller | Update own permitted personal/business profile fields (R135, R156). |
| `/api/admin/users` | GET | Admin | List/search users by name/email (R164–R165). |
| `/api/admin/users/:userId` | GET | Admin | User detail and orders (R166). |
| `/api/admin/users/:userId/ban` | PATCH | Admin | Ban/unban user (R167). |
| `/api/admin/users/:userId/promote` | PATCH | Admin | Promote user; application/status semantics unresolved (R168; A07). |
| `/api/seller-applications` | POST | User | Apply to become seller; persist pending (R066–R067, R131). |
| `/api/seller-applications/me` | GET | User | Own application/status (R132). |
| `/api/admin/seller-applications` | GET | Admin | Review/filter seller applications (R170–R171). |
| `/api/admin/seller-applications/:applicationId/decision` | PATCH | Admin | Approve/reject; update user role/status and notification (R068–R070, R172, R304). |
| `/api/admin/sellers` | GET | Admin | View sellers and filter status (R169–R170). |
| `/api/admin/sellers/:sellerId` | GET | Admin | View a seller’s listings and sales (R174). |
| `/api/admin/sellers/:sellerId/status` | PATCH | Admin | Suspend/ban seller only after representation is clarified (R173, R285; A09). |
| `/api/orders` | GET | User / Seller | Own buyer-side orders; seller can access as buyer too (R116, R153–R154). |
| `/api/orders` | POST | User / Seller | Create purchase order for eligible listing with server-derived amount/shipping details (R194–R195, R212–R213). |
| `/api/orders/:orderId` | GET | Buyer (matching `buyerId`) / Seller as buyer (matching `buyerId`) / Admin | Return own buyer-side order details for Buyer or Seller only when authenticated user matches `buyerId`; Admin may view all. The seller-purchase detail page reuses buyer order-detail content/actions: listing details, seller info, amount, payment status, timeline, mark delivered after shipment, review after delivery, and receipt button for paid orders (R118, R122–R127, R153–R154). Never authorize using request-supplied `buyerId` or `sellerId`. |
| `/api/seller/orders` | GET | Approved Seller | Orders received for own listings (R150–R151). |
| `/api/orders/:orderId/shipped` | PATCH | Approved Seller | Mark shipment shipped (R152, R202). |
| `/api/orders/:orderId/delivered` | PATCH | Buyer; Seller behavior unresolved | Mark delivery according to confirmed responsibility; do not enable both roles until A03 clarified (R120, R125, R152, R203; A03). |
| `/api/admin/orders` | GET | Admin | Search by order ID/user; filter status/payment status/date (R183–R185). |
| `/api/admin/orders/:orderId/refund` | POST | Admin | Handle refund request only when refund flow is clarified (R187; A05, A19). |
| `/api/payments/orders/:orderId` | POST | Buyer / Seller as buyer | Create a Stripe Checkout Session for a valid, non-cancelled order; server loads final amount and returns a validated Stripe Checkout URL (R194–R196, R212–R214). |
| `/api/payments/orders/:orderId/cancel` | POST | Owning buyer / Seller as buyer | Verify or expire the buyer’s own pending Stripe Checkout session before allowing retry; this does not cancel the order (R208, R213–R214). |
| `/api/payments/orders/:orderId/reconcile` | POST | Owning buyer / Seller as buyer | Retrieve the server-stored Checkout Session and reconcile verified payment state when webhooks are delayed; ignore client-supplied payment values (R198, R209–R210, R212). |
| `/api/payments/callback` | GET | Public (Stripe Checkout return) | Stripe Checkout `success_url` target with `session_id={CHECKOUT_SESSION_ID}`. Validates the session ID format, retrieves the Checkout Session server-side from Stripe, verifies metadata/order/currency/amount/listing state, records verified paid/failed state via the shared verification helpers, and redirects to the client order page with a display-only `payment` result (`success`, `verification-failed`, `fail`, or `verification-pending`); never trusts client-supplied payment state (R197–R198, R209–R210). |
| `/api/payments/webhook` | POST | Stripe | Accept raw-body Stripe events only after signature verification; process supported Checkout completion, async success/failure, and expiry events (R197–R210). |
| `/api/payments/:paymentId/receipt` | GET | Owning buyer / Admin | Paid-order receipt access; a seller may access only an order they placed as a buyer. Receipt format/optional PDF distinction unresolved (R119, R127, R211; A12). |
| `/api/payments` | GET | User / Seller / Admin | Role-scoped payment history (R188–R189, R211). |
| `/api/reviews` | POST | Delivered-order buyer | Create one review for delivered order, rating 1–5 (R121, R129–R130, R284). |
| `/api/reviews` | GET | User / Seller | Own submitted reviews where required (R115, R128). |
| `/api/admin/reviews` | GET | Admin | View all reviews (R191). |
| `/api/admin/reviews/:reviewId` | DELETE | Admin | Remove abusive/fraudulent review (R192). |
| `/api/analytics/user` | GET | User | Buyer totals, wishlist count, recent orders/reviews (R111–R115). |
| `/api/users/me/wishlist` | GET | User / Seller as buyer | Read own wishlist IDs/details for the buyer wishlist view; calculate/display required count (R023, R113). View semantics are subject to A11/R274. |
| `/api/users/me/wishlist/:listingId` | PUT | User / Seller as buyer; conditional on A11 | Add a listing ID to own wishlist for the R274 save-for-later behavior. Do not treat mutation as mandatory until A11 is clarified. |
| `/api/users/me/wishlist/:listingId` | DELETE | User / Seller as buyer; conditional on A11 | Remove an ID only if save/remove actions are confirmed under A11. |
| `/api/analytics/seller` | GET | Approved Seller | Seller counts/revenue/shipments/recent orders (R137–R141, R245). |
| `/api/analytics/admin` | GET | Admin | Platform aggregates/trends and seller application counts/approval trends (R157–R163, R245–R253). |
| `/api/assistant/chat` | POST | Public or authenticated user | Conversational shopping assistance grounded in safe actual listing data (R215–R227). Authentication requirement is not specified; expose only safe public listing fields. |

`/api/admin/*` is a route grouping convention, not a bypass: all endpoints still require JWT, admin role and resource checks. User-owned routes always scope database queries to authenticated identity; never accept a client-selected owner as authority (R074, R243–R244).

## 7. Integration flows

### Payment gateway

1. Client requests order creation; server confirms listing eligibility, reads price from MongoDB, stores order with pending/unpaid state and shipping address (R026, R194–R195, R212–R213).
2. Server creates a Stripe Checkout Session using the stored order amount and a Test Mode-only secret key, and returns only a validated HTTPS `checkout.stripe.com` URL (R193, R196, R265). `success_url` targets `${BETTER_AUTH_URL}/api/payments/callback?session_id={CHECKOUT_SESSION_ID}` and `cancel_url` returns to the client order page; non-positive stored amounts are rejected before checkout. If Stripe returns `amount_too_small`, the pending attempt is marked failed and the API responds with `409`.
3. After payment, Stripe returns the browser to `GET /api/payments/callback?session_id=...`. The backend validates the session ID, retrieves the Checkout Session directly from Stripe, verifies metadata, order, currency, minor-unit amount, listing availability, and prior successful payments, and updates state only from that server-side response before redirecting to the client order page (R197–R198, R209–R210). The redirect's `payment` query value is a display notice only.
4. Stripe also sends supported signed webhook events to `POST /api/payments/webhook`, and the buyer can reconcile a stored session after a delayed webhook. Both paths verify server-side Stripe state and check metadata, currency, amount, listing availability, and prior successful payments; no client-supplied payment data is trusted (R197–R198, R208–R210, R214).
5. On verified success, persist payment with unique transaction ID and safe verification metadata; atomically/idempotently set payment/order paid and confirmed and claim the listing as sold; notify buyer/seller as required (R199–R201, R205–R214, R305–R306).
6. The buyer can cancel an open Checkout Session; cancellation only fails the payment attempt, not the order. Failed verification does not mark paid. Refund callbacks/operations remain unspecified; see A05/A19. Protect any stored gateway response (A20).

### AI assistant

Frontend posts chat input to `/api/assistant/chat`. Express assistant service retrieves only public, approved listing fields required for recommendations, passes a constrained prompt/context to Gemini by default (or another suitable provider), and returns grounded results. Do not send credentials, private profile data, or unsafe gateway data to the model; do not invent listing, price, or availability. Provider key exists only in backend environment. Show frontend loading/error states (R215–R227). Chat retention/history is not specified, so no chat collection is proposed.

### Listing/profile/document images

The forms accept listing images, profile images and the seller application's NID/document upload because these are explicit form/data requirements (R023-R025, R029, R053, R066, R146, R148). Send file data with the corresponding listing create/edit, profile update, or seller-application request; validate image fields (R296, R299). The backend stores/transfers files using a storage mechanism selected at implementation and persists only the resulting reference(s) in the already specified `images[]`, `profileImage`, or `nidOrDocument` field. Listing images are validated (JPEG/PNG/WebP content and file signature) and uploaded server-side to Cloudinary as `private` resources using `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` (or `CLOUDINARY_URL`); only generated references are stored in `listings.images`, and `/api/listings/images/:reference` streams a signed Cloudinary private download only when an approved listing references it. This is required in production and avoids runtime local filesystem writes on Vercel/serverless hosts. For local/non-production development when Cloudinary is not configured, the backend stores private image bytes under `LISTING_IMAGE_DIR` (default `server/private-listing-images`) and serves them through the same approved-listing-only proxy; if Cloudinary is partially or later configured, missing Cloudinary assets may fall back to matching legacy local files, and production remains fail-closed (`503`) without Cloudinary. Uploaded images in the client fall back to an inline unavailable placeholder if the proxy returns `404`/`503` or the reference is missing/invalid. Seller documents remain in the configured `SELLER_DOCUMENT_DIR` private directory and are restricted to authorized applicant/admin workflows (R074, R227; A20). No upload collection or MongoDB schema field is added.

### Required notification events

Trigger notifications for: listing approval/rejection to seller (R303); seller-application approval/rejection to applicant (R304); order placed to seller (R305); successful payment to buyer (R306); and order-status updates in the dashboard (R307). Successful/failed operation feedback uses toast notifications (R302). Emit events only after the relevant server-side result is established, including verified payment success. A17 remains unresolved: delivery channel, persistence, unread/read state, and delivery guarantees are unspecified. Do not infer email (optional R277), realtime transport, or a notifications collection as mandatory.

## 8. Validation, environment, security and deployment

### Validation and security boundaries

- Validate every request on the backend and give matching frontend feedback. Enforce registration required fields, unique email, password length/case rules, listing price/images/category, allowed enum values, and server-computed payment amount (R057–R059, R296–R301).
- Authenticate JWT then authorize role/status then check ownership before accessing or mutating data (R071–R075, R237–R244, R286).
- Prevent duplicate payment per order and duplicate review per order with database uniqueness/idempotency plus service checks (R028, R130, R208, R214).
- Protect admin APIs, user/seller records, seller application documents, and payment data; return only safe fields to public pages and AI context (R074, R227, R243–R244, A20).
- CORS allowlist only deployed frontend origin(s); configure production client/server origins and callback URLs. Direct route refresh, private session restoration, all-role authorization, and live payment callback/reconciliation must be deployment-tested (R016-R021); the 2026-12-28 pass verified these except that production Stripe webhook auto-delivery remains externally misconfigured and relies on backend callback/reconciliation (see `docs/assignment-audit.md` residual risks).
- Do not add rate-limiting, audit-log collections, or other security product features not required in the audit. Standard implementation hardening may be applied without changing business scope.

### Release and submission checks

- Keep client/server change history meeting the required minimum of 20 meaningful client commits and 12 meaningful server commits with descriptive messages (R009).
- Provide a README with project name, purpose, live URL, key features, test credentials for Admin/User/Seller, and npm packages used (R010). Submission supplies Admin email/password, live URL, and server repository; client repository is optional (R267–R271).
- Preserve a distinctive professional design and do not directly copy the cited reference layouts or prior assignment projects (R013–R015, R333–R334).
- Production verification covers landing URL, direct refresh of every route, no login redirect on valid private-route refresh, CORS/API health, all three roles’ authorization, and deployed payment callbacks (R016–R021).
- Verify production requests produce no CORS, 404, or 504 failures in supported flows, alongside the live landing-page and private-route refresh checks (R016–R019).

### Environment variables

Names are a practical configuration convention; exact names are not prescribed. Keep secrets in each deployment’s environment configuration and out of committed files.

| Variable | Where | Purpose |
|---|---|---|
| `MONGODB_URI` | Backend only | MongoDB credentials/connection (R012). |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Backend; URL may have a non-secret client counterpart | BetterAuth signing/session configuration; never expose secret (R052, R237–R240). |
| `CLIENT_ORIGIN` | Backend | CORS allowlist. |
| `NEXT_PUBLIC_API_BASE_URL` | Frontend | Public API origin only; contains no secret (R011). |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Backend only | Stripe Checkout session creation and webhook signature verification (R193, R197–R198). |
| `GEMINI_API_KEY` (or selected provider equivalent) | Backend only | Assistant provider credential (R225–R226). |

Never put database, BetterAuth signing, payment, or AI credentials in browser bundles or README/test credentials (R010–R012, R225). Keep test credentials for roles as submission documentation requirements, managed separately from secrets (R010, R267–R268).

### MongoDB test isolation

The application selects the `bechedaw` database outside test mode, regardless of the database path in `MONGODB_URI`. In `NODE_ENV=test`, the database path must be a recognized randomized integration-test name; the configuration rejects `bechedaw`, `test`, and non-random names before connecting the application client. Each integration test seeds and drops only its own randomized database. Never point a test harness at either protected database.

### Minimum package set

Install only the chosen alternative(s); versions and exact BetterAuth/JWT API must be checked at implementation time. Package names below reflect the audited stack or direct runtime needs, not additional features.

**Frontend**

| Package | Reason / requirement |
|---|---|
| `next`, `react`, `react-dom` | Next.js App Router frontend (R254). |
| `typescript` **or** JavaScript runtime only | Assignment allows TypeScript or JavaScript (R256). |
| `tailwindcss` | Required styling system (R257). |
| One of `@heroui/react`, `daisyui` (Tailwind plugin), or ShadCN UI component setup | Assignment-listed UI choice; select one, do not combine without need (R255). |
| `framer-motion` **or** `motion` | Required homepage motion library choice (R106, R258). |
| BetterAuth client API exported by the selected `better-auth` version | Session-aware login and protected requests (R052, R237–R238); use its documented client export rather than assuming a separate package. |

**Backend**

| Package | Reason / requirement |
|---|---|
| `express` | Required modular Express API (R262–R264). |
| `mongodb` | MongoDB driver, references and aggregation pipelines (R252–R253, R263). |
| `better-auth` | Authentication and BetterAuth-compatible JWT flow (R052, R237–R240, R259). |
| `cors` | Configure frontend/backend cross-origin requests for production (R016, R238). |
| `dotenv` (local development only, if deployment does not inject env vars) | Load local environment configuration; secrets remain environment-supplied (R012). |
| `stripe` SDK | Integrate the selected Stripe payment gateway (R193, R265). |
| Gemini SDK supported by the chosen API version, or selected alternative provider SDK | Backend-only assistant integration (R216, R225–R226, R266). |

No separate ORM, schema package, upload provider, chart library, or notification package is mandated. Choose validation/chart packages only if implementation needs them and keep them within existing audited behavior; no package is installed by this architecture task.

## 9. Requirement traceability by architecture section

| Architecture section | Requirement IDs covered |
|---|---|
| 1. System outline | R001, R009–R021, R254–R266 |
| 2. Frontend structure | R023, R034–R051, R076–R110, R111–R192, R274, R287–R332 |
| 3. Backend structure/error handling | R007, R016, R052, R071–R075, R163, R237–R253, R262–R264, R294, R296 |
| 4. Database | R022–R033, R058, R129–R130, R145, R182, R199, R205–R214, R252–R253, R284 |
| 5. Authentication/authorization | R019–R020, R051–R075, R134–R136, R155–R156, R167–R173, R237–R244, R278–R286 |
| 6. API plan | R023, R035–R036, R047, R050–R051, R066–R075, R081–R092, R111–R192 (including seller listing read/detail R142–R148 and Admin category CRUD/list-all R180–R182), R194–R214, R228–R253, R274, R280–R286 |
| 7. Integrations, images and notifications | R023, R025, R029, R053, R066, R146, R148, R193–R227, R265–R266, R287, R290, R296, R299, R302–R307 |
| 8. Validation, environment, security, deployment, packages | R009–R021, R023, R053–R060, R066, R071–R075, R208, R214, R225–R227, R237–R244, R286–R301, R254–R266 |
| 9. Traceability | Cross-reference index for the architecture above |

## 10. Unresolved decisions carried from the audit

- **A01:** Assignment claims eight MongoDB collections but specifies seven and skips number 7. This blueprint uses only the seven specified collections.
- **A02:** `approved` versus `active` listing statuses and public/sellable transition.
- **A03:** Seller versus buyer responsibility for marking delivered.
- **A05:** Refund lifecycle and order/payment status outcomes.
- **A06–A07:** Rejected seller registration/upgrade behavior and whether admin promotion bypasses an application.
- **A08:** Listing edits/deletion with confirmed orders and historical record preservation.
- **A09–A10:** Seller suspension representation and “verify accounts” semantics.
- **A11–A12:** Baseline wishlist actions and receipt/PDF behavior.
- **A17:** Notification channel/persistence. No collection has been added for notifications.
- **A19–A20:** Refund policy and safe gateway-response retention.
- **A21:** Seller trust-score formula, aggregation and display location.
- **A11 (wishlist):** The audit requires wishlist count and defines stored listing IDs, while wishlist save/view/buy language is marked optional and baseline actions/routes are called unclear. The page and API mutations above remain conditional; confirm whether save/remove/view are mandatory. Price-drop alerts remain optional.
- **Contact form:** No contact-form submission requirement exists in the audit; only Contact Page/contact information are specified (R047, R050). No submission flow is designed.
- **Admin profile:** A profile section in the dashboard header is required (R328). No separate Admin profile editing page or fields are specified.
- **Password handling:** BetterAuth owns password processing; plaintext storage is prohibited. The exact secure credential field mapping remains subject to adapter schema verification (R023, R052–R053, R259–R260; A01).
- **Images/documents:** Storage provider, binary storage format and file constraints are not specified. Implement against the named fields only; choose no provider until deployment requirements are known (R023–R025, R029, R053, R066, R146, R148, R299).
- **Notifications:** Event triggers are required; channel and persistence remain unresolved (R302–R307; A17). Email remains optional (R277).
- Stripe is the selected payment gateway and AI defaults to Gemini but permits another suitable provider (R193, R216, A14).

Do not turn any unresolved item into a schema field, status transition, endpoint permission, or business rule without clarification. This architecture introduces no eighth collection and does not implement optional distinction features by default.
