# Bechedaw.com Assignment Audit & Implementation Plan

**Source of truth:** `Assignment-10_CAT_0004.md.txt`, inspected in full (581 lines). The requested path `Assignment-10_CAT_0004.md` is not present; this is the only matching assignment file. Line references below refer to the supplied `.md.txt` file. Initial audit preceded implementation; current S4–S11 implementation, verification, and deployment-readiness status are recorded below.

## Audit conventions

- Each independently verifiable requirement has a unique `R` ID. Similar-looking criteria remain separate where independently acceptable/testable.
- “Exact requirement” quotes assignment wording; table shorthand is used only for common exact quoted text where unambiguous.
- `F`, `B`, `Both` mean frontend, backend, or both. `N/A` means delivery/process rather than application code.
- Priority is `Mandatory` unless explicitly called optional in the source. Optional requirements retain their optional status.
- Requirement statuses reflect implementation verified through S11; requirements outside verified stages retain their prior planning status.
- Acceptance criteria restate the source as an observable pass condition; they do not add scope. Where source behavior is underspecified, see §4.

## A. Complete Requirement Traceability Matrix

### Scope, delivery, and data model

| ID | Exact requirement | Module / role | Side | Acceptance criteria | Source | Priority | Status |
|---|---|---|---|---|---|---|---|
| R001 | “full-stack, role-based community marketplace where users can buy and sell pre-owned products” | Scope | Both | Buyers can buy and sellers can offer pre-owned goods in a role-based product. | 17–23 | Mandatory | Not Started |
| R002 | “verified seller system (admin approval required before selling)” | Seller governance | Both | A seller cannot sell/create listings until approved. | 32–39; 49–54 | Mandatory | COMPLETE |
| R003 | “moderated listing approval system” | Listings | Both | New listing remains unavailable publicly pending admin decision. | 32–39; 55–65 | Mandatory | PASS |
| R004 | “Advanced search, filtering, and category browsing.” | Search | Both | Search/filter/sort/pagination behavior is available as specified in R228–R236. | 32–39; 491–504 | Mandatory | PASS |
| R005 | “Secure online payment through an integrated gateway.” | Payments | Both | A supported gateway payment is verified server-side and persisted. | 32–39; 381–407 | Mandatory | PASS |
| R006 | “Buyer reviews and rating-based seller trust scores.” | Reviews | Both | Buyer can review eligible order; ratings/feedback are stored. Calculation method and where/how the rating-based seller trust score is calculated and displayed are unspecified; see A21. | 32–39 | Mandatory | Not Started |
| R007 | “Admin-controlled user management, and platform analytics.” | Admin | Both | Admin manages accounts and sees platform statistics. | 32–39; 329–380; 519–531 | Mandatory | Not Started |
| R008 | “An AI-powered shopping assistant that helps users find products faster.” | AI | Both | Assistant offers the challenge features in R215–R227. | 32–39; 468–490 | Mandatory | PASS |
| R009 | “at least 20 meaningful commits on the client side and 12 meaningful commits on the server side, with descriptive commit messages.” | Submission | N/A | Git history contains >=20 meaningful client and >=12 meaningful server commits with descriptive messages. | 72–86 | Mandatory | PASS |
| R010 | “Include a README file with the project name, purpose, live URL, key features, test credentials for all three roles, and npm packages used.” | Documentation | N/A | README contains every listed item and credentials for Admin, User, Seller. | 72–86 | Mandatory | PARTIAL |
| R011 | “Secure frontend configuration keys using environment variables.” | Configuration | F | Frontend configuration secrets/keys are environment-configured, not embedded in source. | 72–86 | Mandatory | PASS |
| R012 | “Secure your MongoDB credentials and third-party API keys using environment variables.” | Configuration | B | MongoDB credentials and third-party keys come from environment variables. | 72–86 | Mandatory | PASS |
| R013 | “Create a professional design that attracts recruiters. Ensure proper color contrast, alignment, spacing, and consistency.” | UI/UX | F | Design is professional and demonstrates contrast, alignment, spacing, consistency. | 72–86 | Mandatory | PASS |
| R014 | “Avoid generic designs. Your website should have a unique visual identity and a professional appearance.” | UI/UX | F | Site has a distinctive, professional visual identity. | 72–86; 437–449 | Mandatory | PASS |
| R015 | “If your project is found similar to any previous module, conceptual session, or assignment project, you will receive 0…” | Originality | F | Deliverable is not substantially copied from cited prior work. | 72–86 | Mandatory | PARTIAL |
| R016 | “Ensure that your server works perfectly in production without CORS, 404, or 504 errors.” | Deployment | Both | Production server requests operate without these errors in intended flows. | 87–99 | Mandatory | PARTIAL |
| R017 | “Ensure that your live link works correctly and does not display errors when landing on the website.” | Deployment | Both | Deployed live URL loads without landing errors. | 87–99 | Mandatory | BLOCKED |
| R018 | “Ensure that refreshing any route does not result in an error.” | Deployment/routing | Both | Direct load and refresh work on every route. | 87–99 | Mandatory | PARTIAL |
| R019 | “Logged-in users must not be redirected to the login page when refreshing a private route.” | Auth/deployment | Both | Authenticated private-route refresh preserves session and route. | 87–99 | Mandatory | PARTIAL |
| R020 | “Ensure that authentication and authorization work correctly in production for all three roles.” | Auth/deployment | Both | Admin, user, and seller authz works in deployment. | 87–99 | Mandatory | PARTIAL |
| R021 | “Ensure that payment functionality works correctly in the deployed environment.” | Payments/deployment | Both | Production payment flow completes and verifies correctly. | 87–99 | Mandatory | BLOCKED |
| R022 | “The platform will use 8 MongoDB collections.” | Database | B | Collection inventory has eight collections or ambiguity is clarified before schema signoff. | 100–131 | Mandatory | Not Started |
| R023 | `users`: “_id, name, email, password, profileImage, phone, address, role (admin | user | seller), sellerStatus (pending | approved | rejected; only relevant when role = seller), businessName, businessDescription, isBanned, wishlist (array of listing IDs), createdAt, updatedAt.” | Database/users | B | User records support exactly the listed fields, role/status values and seller-only relevance; wishlist entries reference listings. | 103–106 | Mandatory | Not Started |
| R024 | `categories`: “_id, name, description, image, isActive, createdAt.” | Database/categories | B | Category records expose the listed fields. | 107–110 | Mandatory | Not Started |
| R025 | `listings`: “_id, title, description, images[], price, categoryId, condition (new | like-new | used | refurbished), location, sellerId, status (pending | approved | rejected | sold | active), isFeatured, views, createdAt, updatedAt.” | Database/listings | B | Listing schema accepts listed fields and enum values; category/seller references resolve. | 111–115 | Mandatory | Not Started |
| R026 | `orders`: “_id, buyerId, sellerId, listingId, amount, status (pending | confirmed | shipped | delivered | cancelled | refunded), paymentStatus (unpaid | paid | failed | refunded), shippingAddress, createdAt, updatedAt.” | Database/orders | B | Order schema includes listed fields/enums and references buyer, seller, listing. | 117–120; 135–137 | Mandatory | Not Started |
| R027 | `payments`: “_id, orderId, transactionId (unique), amount, method, status (pending | paid | failed | refunded), gatewayResponse, createdAt.” | Database/payments | B | Payment records include fields; transactionId is unique and order reference resolves. | 121–124 | Mandatory | Not Started |
| R028 | `reviews`: “_id, orderId (unique), reviewerId, sellerId, listingId, rating (1-5), comment, createdAt.” | Database/reviews | B | Review fields enforced; one review per order and rating is 1–5. | 125–127 | Mandatory | Not Started |
| R029 | `sellerApplications`: “_id, userId, businessName, businessDescription, nidOrDocument, status (pending | approved | rejected), reviewedBy, reviewedAt, createdAt.” | Database/sellerApplications | B | Application records include listed fields and status values. | 128–131 | Mandatory | Not Started |
| R030 | “users stores all roles with a single role field (admin | user | seller) and sellerStatus for seller-specific approval tracking.” | Database/users | B | A single role field represents role; sellerStatus is for seller approval. | 132–134 | Mandatory | Not Started |
| R031 | “Seller accounts become fully functional only after sellerStatus = approved.” | Database/auth | Both | Seller-only capabilities are unavailable until status approved. | 132–134 | Mandatory | Not Started |
| R032 | “Users own listings as sellers; listings belong to categories; orders reference a buyer (user), a seller (user with seller role), and a listing; payments reference an order; reviews reference a completed order.” | Data relationships | B | These associations are represented and used; review references delivered/completed order. | 135–137 | Mandatory | Not Started |
| R033 | “sellerApplications is a dedicated collection to keep the approval workflow clean and auditable.” | Database | B | Seller applications are persisted in a dedicated collection with review data. | 138–139 | Mandatory | Not Started |

### Global navigation, public pages, and registration/authentication

| ID | Exact requirement | Module / role | Side | Acceptance criteria | Source | Priority | Status |
|---|---|---|---|---|---|---|---|
| R034 | Navbar: “Display the Bechedaw.com logo and website name.” | Navigation | F | Logo and name appear in navbar. | 140–152 | Mandatory | Not Started |
| R035 | Navbar links: “Home, Browse Listings, Categories, About Us, Contact.” | Navigation | F | Each named link is present and navigates to its page. | 140–152 | Mandatory | Not Started |
| R036 | Navbar: “Include a search bar to find products.” | Search/navigation | F | Search control is present and finds products. | 140–152 | Mandatory | PASS |
| R037 | “Display Login and Register buttons for unauthenticated users.” | Navigation/auth | F | Anonymous navbar shows both buttons. | 140–152 | Mandatory | Not Started |
| R038 | After login, “display the user's profile image and a dropdown menu” with “Dashboard link (role-specific).” | Navigation/auth | F | Signed-in navbar shows profile image and role-appropriate dashboard link. | 146–152 | Mandatory | Not Started |
| R039 | Dropdown: “My Listings (only for sellers).” | Navigation/seller | F | Seller sees My Listings; non-seller does not. | 146–152 | Mandatory | Not Started |
| R040 | Dropdown: “My Orders.” | Navigation | F | Authenticated dropdown includes My Orders. | 146–152 | Mandatory | Not Started |
| R041 | Dropdown: “Profile Settings.” | Navigation | F | Authenticated dropdown includes Profile Settings. | 146–152 | Mandatory | Not Started |
| R042 | Dropdown: “Logout.” | Navigation/auth | F | Authenticated dropdown has functioning logout. | 146–152 | Mandatory | Not Started |
| R043 | “navbar must be fully responsive with a mobile-friendly hamburger menu.” | Navigation/responsive | F | Navbar adapts to mobile and hamburger menu works. | 140–152 | Mandatory | Not Started |
| R044 | Footer: “Bechedaw.com logo and a short description.” | Footer | F | Footer displays both. | 153–160 | Mandatory | Not Started |
| R045 | Footer: “Quick navigation links.” | Footer | F | Quick links are present and navigate. | 153–160 | Mandatory | Not Started |
| R046 | Footer: “Links to important pages such as About Us, Contact, and Terms.” | Footer | F | About, Contact, Terms links are present. | 153–160 | Mandatory | Not Started |
| R047 | Footer: “Contact information and social media links (use the new X logo, not the old Twitter bird).” | Footer | F | Contact/social links appear and X uses current X logo. | 153–160 | Mandatory | Not Started |
| R048 | Footer: “Copyright information.” | Footer | F | Copyright text appears. | 153–160 | Mandatory | Not Started |
| R049 | Footer: “A newsletter subscription section (UI only).” | Footer | F | Subscription UI is shown; no backend subscription required by this line. | 153–160 | Mandatory | Not Started |
| R050 | Pages: “Home Page”; “Browse Listings Page”; “Listing Details Page”; “Category Page”; “About Us Page”; “Contact Page”; “Login Page”; “Register Page (with role selection: Buy or Sell)”; “Become a Seller Page (for existing users)”; “User Dashboard”; “Seller Dashboard”; “Admin Dashboard”; “Not Found (404) Page”; “Unauthorized Access Page.” | Routes/pages | F | Each named page exists; registration offers Buy/Sell. | 161–177 | Mandatory | Not Started |
| R051 | “Ensure that private pages are accessible only to authenticated users with the appropriate role.” | Route access | Both | Anonymous/wrong-role access to private pages is denied. | 176–177 | Mandatory | Not Started |
| R052 | “Implement authentication using BetterAuth with the MongoDB adapter.” | Authentication | Both | BetterAuth uses MongoDB adapter for authentication. | 178–180; 532–547 | Mandatory | Not Started |
| R053 | Registration fields: “name, email, password, profile image, and role selection (Buy or Sell).” | Registration | Both | Registration form and persistence support each field and role option. | 180–190 | Mandatory | Not Started |
| R054 | Buy selection: “role = user, and the account is active immediately.” | Registration | B | Buy registration creates active user-role account. | 181–190 | Mandatory | Not Started |
| R055 | Sell selection: “role = seller and sellerStatus = pending.” | Registration | B | Sell registration creates pending seller. | 181–190 | Mandatory | Not Started |
| R056 | Pending seller “can log in but cannot create listings until the admin approves it.” | Registration/seller auth | Both | Pending seller can authenticate but listing creation is denied. | 181–190 | Mandatory | Not Started |
| R057 | “All required fields must be validated.” | Registration | Both | Missing/invalid required registration fields produce validation errors on client and server. | 181–190 | Mandatory | Not Started |
| R058 | “Email addresses must be unique.” | Registration | B | Duplicate email registration is rejected. | 181–190 | Mandatory | Not Started |
| R059 | Password: “minimum 6 characters, at least one uppercase and one lowercase letter.” | Registration | Both | Password not meeting all three conditions is rejected. | 181–190 | Mandatory | Not Started |
| R060 | “Display appropriate success and error messages.” | Registration | F | Registration success and failure each show appropriate message. | 181–190 | Mandatory | Not Started |
| R061 | “Users can log in using their registered email and password.” | Login | Both | Valid registered credentials authenticate. | 191–196 | Mandatory | Not Started |
| R062 | “Implement Google social login (optional).” | Login | Both | If implemented, Google login authenticates; not required for baseline. | 191–196 | Optional | Not Started |
| R063 | “Display meaningful error messages for invalid credentials.” | Login | F | Invalid credentials show a meaningful error. | 191–196 | Mandatory | Not Started |
| R064 | “Maintain authenticated sessions after page reloads.” | Authentication | Both | Reload retains valid session. | 191–196 | Mandatory | Not Started |
| R065 | “Implement secure logout functionality.” | Authentication | Both | Logout ends authenticated session securely. | 191–196 | Mandatory | Not Started |
| R066 | Become-seller application fields: “business name, description, NID/document upload.” | Seller application | Both | Existing user can submit those fields and document. | 197–203 | Mandatory | PASS |
| R067 | “The application is stored in the sellerApplications collection with status = pending.” | Seller application | B | Submission creates pending sellerApplications record. | 197–203 | Mandatory | PASS |
| R068 | “Admin reviews the application and either approves or rejects it.” | Seller application/admin | Both | Admin can approve or reject a pending application. | 197–203 | Mandatory | COMPLETE |
| R069 | “On approval, the user's role becomes seller and sellerStatus = approved.” | Seller application | B | Approval updates both role and sellerStatus. | 197–203 | Mandatory | PASS |
| R070 | “On rejection, the user stays as a user and receives a rejection notification.” | Seller application | Both | Rejected applicant remains user and receives notification. | 197–203 | Mandatory | COMPLETE |
| R071 | “Implement role-based access control (RBAC) for Admin, User, and Seller.” | Authorization | Both | All three roles have role-checked access. | 204–209 | Mandatory | Not Started |
| R072 | “Unauthorized users must not access protected routes or APIs.” | Authorization | Both | Unauthorized page and API request are denied. | 204–209 | Mandatory | Not Started |
| R073 | “Protect backend APIs using JWT verification middleware and role checks.” | Authorization | B | Protected endpoints verify token and role in middleware. | 204–209 | Mandatory | Not Started |
| R074 | “Prevent users from accessing other users' resources by manipulating frontend routes or payloads.” | Authorization/ownership | B | Changing URL/body cannot access another user's records. | 204–209 | Mandatory | Not Started |
| R075 | “Pending sellers must not be able to create listings or access seller-only APIs.” | Authorization/seller | B | Both listing creation and all seller-only APIs deny pending sellers. | 204–209 | Mandatory | Not Started |

### Homepage, buyer dashboard, seller dashboard, admin, listing moderation

| ID | Exact requirement | Module / role | Side | Acceptance criteria | Source | Priority | Status |
|---|---|---|---|---|---|---|---|
| R076 | Hero: “Attractive banner related to buying and selling pre-owned goods.” | Home | F | Hero includes relevant banner. | 210–216 | Mandatory | Not Started |
| R077 | Hero: “Meaningful heading and description explaining the platform.” | Home | F | Heading and description communicate marketplace purpose. | 210–216 | Mandatory | Not Started |
| R078 | Hero primary CTA: “Start Selling”. | Home | F | Primary CTA has this label and leads to seller start flow. | 210–216 | Mandatory | Not Started |
| R079 | Hero secondary CTA: “Explore Listings”. | Home | F | Secondary CTA has this label and opens listings. | 210–216 | Mandatory | Not Started |
| R080 | “Use relevant imagery and a strong visual layout.” | Home | F | Relevant imagery and coherent layout are present. | 210–216 | Mandatory | Not Started |
| R081 | “Display featured approved listings from the database.” | Home/listings | Both | Homepage features only approved, featured listings loaded from backend. | 217–228 | Mandatory | Not Started |
| R082 | Each featured card: “Listing image.” | Home | F | Card displays listing image. | 217–228 | Mandatory | Not Started |
| R083 | Each featured card: “Title.” | Home | F | Card displays title. | 217–228 | Mandatory | Not Started |
| R084 | Each featured card: “Short description.” | Home | F | Card displays short description. | 217–228 | Mandatory | Not Started |
| R085 | Each featured card: “Price.” | Home | F | Card displays price. | 217–228 | Mandatory | Not Started |
| R086 | Each featured card: “Category.” | Home | F | Card displays category. | 217–228 | Mandatory | Not Started |
| R087 | Each featured card: “Condition badge.” | Home | F | Card displays condition badge. | 217–228 | Mandatory | Not Started |
| R088 | Each featured card: “Seller location.” | Home | F | Card displays seller location. | 217–228 | Mandatory | Not Started |
| R089 | Each featured card: “View Details button.” | Home | F | Button opens correct listing details. | 217–228 | Mandatory | Not Started |
| R090 | “The data must be loaded dynamically from the backend.” | Home | Both | Cards use runtime backend data, not hard-coded listings. | 217–228 | Mandatory | Not Started |
| R091 | “Display a skeleton loader while fetching.” | Home/loading | F | Skeleton visible during listing fetch. | 217–228 | Mandatory | PASS |
| R092 | “an appropriate empty state if no listings exist.” | Home | F | Empty dataset displays appropriate empty state. | 217–228 | Mandatory | PASS |
| R093 | How it works step 1: “Create your account (as Buyer or Seller).” | Home | F | Step shown. | 229–235 | Mandatory | Not Started |
| R094 | Step 2: “List your product or browse listings.” | Home | F | Step shown. | 229–235 | Mandatory | Not Started |
| R095 | Step 3: “Complete a secure transaction.” | Home | F | Step shown. | 229–235 | Mandatory | Not Started |
| R096 | Step 4: “Receive your product and leave a review.” | Home | F | Step shown. | 229–235 | Mandatory | Not Started |
| R097 | “Use icons or simple illustrations.” | Home | F | Steps use icons or simple illustrations. | 229–235 | Mandatory | Not Started |
| R098 | Popular Categories: “Display interactive category cards such as Electronics, Furniture, Vehicles, Books, Fashion, and Home Appliances.” | Home/categories | F | Interactive cards for named examples/categories appear. | 236–239 | Mandatory | Not Started |
| R099 | Why Choose benefits: “Verified Sellers.” | Home | F | Benefit displayed. | 240–245 | Mandatory | Not Started |
| R100 | Why Choose benefits: “Moderated Listings.” | Home | F | Benefit displayed. | 240–245 | Mandatory | Not Started |
| R101 | Why Choose benefits: “Secure Payments.” | Home | F | Benefit displayed. | 240–245 | Mandatory | Not Started |
| R102 | Why Choose benefits: “Community Reviews.” | Home | F | Benefit displayed. | 240–245 | Mandatory | Not Started |
| R103 | Why Choose benefits: “AI Shopping Assistant.” | Home | F | Benefit displayed. | 240–245 | Mandatory | PASS |
| R104 | “Display customer testimonials dynamically if available.” | Home | Both | Available testimonials are dynamically displayed; absent testimonials do not require fabricated content. | 246–251 | Mandatory | PASS |
| R105 | “Include a CTA section encouraging users to start selling.” | Home | F | Seller CTA section appears. | 246–251 | Mandatory | PASS |
| R106 | “Implement animations with Framer Motion or Motion.” | Home | F | Homepage uses either named motion library. | 246–251 | Mandatory | PASS |
| R107 | “Add smooth scrolling and appropriate hover interactions.” | Home | F | Smooth scrolling and hover interactions function. | 246–251 | Mandatory | PASS |
| R108 | “Maintain a consistent design throughout the homepage.” | Home | F | Home sections share coherent design. | 246–251 | Mandatory | PASS |
| R109 | “Each stakeholder must have a separate dashboard with role-specific navigation and permissions.” | Dashboards | Both | Three role dashboards have distinct nav and permission boundaries. | 252–255 | Mandatory | PASS |
| R110 | Dashboard shell: “responsive sidebar, header, profile section, and main content area.” | Dashboards | F | Each dashboard shell contains these responsive elements. | 252–255 | Mandatory | PASS |
| R111 | Buyer overview route `/dashboard/user`: display “Total Orders placed.” | Buyer | Both | Count displayed for current buyer. | 256–264 | Mandatory | PASS |
| R112 | Buyer overview: display “Total Amount Spent.” | Buyer | Both | Aggregate spend displayed for current buyer. | 256–264 | Mandatory | PASS |
| R113 | Buyer overview: display “Wishlist Count.” | Buyer | Both | Current wishlist count displayed. | 256–264 | Mandatory | PASS |
| R114 | Buyer overview: display “Recent Orders.” | Buyer | Both | Recent buyer orders displayed. | 256–264 | Mandatory | PASS |
| R115 | Buyer overview: display “Recent Reviews.” | Buyer | Both | Recent buyer reviews displayed. | 256–264 | Mandatory | PASS |
| R116 | Buyer orders route `/dashboard/user/orders`: “Display all orders placed by the user.” | Buyer/orders | Both | Current user sees all own orders. | 265–272 | Mandatory | PASS |
| R117 | Orders list: “Show order ID, listing title, amount, payment status, and order status.” | Buyer/orders | F | Each order row/card displays each named field. | 265–272 | Mandatory | PASS |
| R118 | “Allow viewing order details.” | Buyer/orders | Both | Order opens its detail route. | 265–272 | Mandatory | PASS |
| R119 | “Allow downloading a payment receipt (optional).” | Buyer/orders | Both | Receipt download works if implemented; explicitly optional. | 265–272 | Optional | PASS |
| R120 | “Allow marking orders as delivered once received.” | Buyer/orders | Both | Buyer can mark received order delivered, subject to shipment state. | 265–272 | Mandatory | PASS |
| R121 | “Allow leaving a review for delivered orders.” | Buyer/reviews | Both | Delivered order enables review. | 265–272 | Mandatory | PASS |
| R122 | Buyer detail `/dashboard/user/orders/[id]`: “Show listing details.” | Buyer/order details | F | Listing details appear. | 273–278 | Mandatory | PASS |
| R123 | Buyer detail: “seller info.” | Buyer/order details | F | Seller information appears. | 273–278 | Mandatory | PASS |
| R124 | Buyer detail: “amount, payment status, and order timeline.” | Buyer/order details | Both | Amount, payment status and timeline appear. | 273–278 | Mandatory | PASS |
| R125 | “Show a ‘Mark as Delivered’ action after the seller ships the item.” | Buyer/order details | Both | Action appears after shipped and updates order appropriately. | 273–278 | Mandatory | PASS |
| R126 | “Show a ‘Leave a Review’ action once the order is delivered.” | Buyer/order details | Both | Action appears for delivered order. | 273–278 | Mandatory | PASS |
| R127 | “Show a download receipt button for paid orders.” | Buyer/order details | Both | Paid order shows receipt download button. | 273–278 | Mandatory | PASS |
| R128 | Buyer reviews `/dashboard/user/reviews`: “Display reviews submitted by the user.” | Buyer/reviews | Both | Current user's reviews displayed. | 279–282 | Mandatory | PASS |
| R129 | “Only allow reviewing delivered orders.” | Reviews | Both | Server rejects review for undelivered order. | 279–282 | Mandatory | PASS |
| R130 | “Prevent duplicate reviews for the same order.” | Reviews | Both | Second review for order rejected/enforced unique. | 279–282; 577–581 | Mandatory | PASS |
| R131 | Become seller route `/dashboard/user/become-seller`: “Provide a form to submit a seller application.” | Buyer/seller application | Both | Form submits application. | 283–287 | Mandatory | PASS |
| R132 | “Show application status if one already exists (pending, approved, or rejected).” | Buyer/seller application | Both | Existing application status shown. | 283–287 | Mandatory | PASS |
| R133 | “If approved, redirect to the seller dashboard.” | Buyer/seller application | F | Approved user is redirected to seller dashboard. | 283–287 | Mandatory | COMPLETE |
| R134 | Buyer profile `/dashboard/user/profile`: “Display user profile information.” | Buyer/profile | F | Profile details shown. | 288–291 | Mandatory | PASS |
| R135 | “Allow updating name, profile image, phone number, and address.” | Buyer/profile | Both | Authenticated user can update these fields only on own profile. | 288–291 | Mandatory | PASS |
| R136 | Seller dashboard `/dashboard/seller`: “Only sellers with sellerStatus = approved can access this dashboard. Pending sellers see a status page instead.” | Seller/auth | Both | Approved seller enters dashboard; pending seller gets status page. | 292–295 | Mandatory | Not Started |
| R137 | Seller overview: “Total Listings (active, pending, sold).” | Seller | Both | Seller sees listing totals by these statuses. | 296–302 | Mandatory | PASS |
| R138 | Seller overview: “Total Orders Received.” | Seller | Both | Received-order total displayed. | 296–302 | Mandatory | PASS |
| R139 | Seller overview: “Total Sales Revenue.” | Seller | Both | Sales revenue total displayed. | 296–302 | Mandatory | PASS |
| R140 | Seller overview: “Pending Shipments.” | Seller | Both | Pending shipment total displayed. | 296–302 | Mandatory | PASS |
| R141 | Seller overview: “Recent Orders.” | Seller | Both | Recent received orders displayed. | 296–302 | Mandatory | PASS |
| R142 | Seller listings `/dashboard/seller/listings`: “Display all listings created by the seller.” | Seller/listings | Both | Seller sees own listings only. | 303–308 | Mandatory | PASS |
| R143 | Listings: “Show title, price, status, views, and created date.” | Seller/listings | F | Each item displays all named fields. | 303–308 | Mandatory | PASS |
| R144 | “Allow editing and deleting listings.” | Seller/listings | Both | Owner can edit/delete own listing. | 303–308 | Mandatory | PASS |
| R145 | “Deleting a listing with existing orders must not affect historical records.” | Seller/listings | B | Deletion preserves existing order/history integrity. | 303–308 | Mandatory | PASS |
| R146 | Create route `/dashboard/seller/listings/create`; fields “Title, Description, Category, Condition, Price, Location, and Images.” | Seller/listings | Both | Form captures all named fields. | 309–312 | Mandatory | PASS |
| R147 | “Save the listing as pending for admin approval.” | Seller/listings | B | Creation persists pending listing, not public. | 309–312 | Mandatory | PASS |
| R148 | Edit route `/dashboard/seller/listings/[id]/edit`: “Allow updating listing details and images.” | Seller/listings | Both | Owner can update details/images. | 313–315 | Mandatory | PARTIAL |
| R149 | “Handle listings with existing confirmed orders carefully.” | Seller/listings/orders | B | Editing does not compromise confirmed-order integrity; exact behavior needs clarification. | 313–315 | Mandatory | BLOCKED |
| R150 | Seller sales `/dashboard/seller/sales`: “Display all orders received for the seller's listings.” | Seller/sales | Both | Seller sees orders for own listings. | 316–320 | Mandatory | PASS |
| R151 | Seller sales: “Show buyer information, amount, payment status, and order status.” | Seller/sales | F | Each row displays named details. | 316–320 | Mandatory | PASS |
| R152 | “Allow marking orders as shipped and delivered.” | Seller/sales | Both | Seller can set shipped/delivered as authorized; conflict with buyer delivery action noted. | 316–320 | Mandatory | PARTIAL |
| R153 | Seller purchases `/dashboard/seller/purchases`: “Display orders placed by the seller as a buyer.” | Seller/purchases | Both | Seller sees own buyer-side purchases. | 321–324 | Mandatory | PASS |
| R154 | “Provide the same features as the user's My Orders page.” | Seller/purchases | Both | Seller gets R116–R130 order features in buyer capacity. | 321–324 | Mandatory | PASS |
| R155 | Seller profile `/dashboard/seller/profile`: “Display seller business information and personal details.” | Seller/profile | F | Business and personal details displayed. | 325–328 | Mandatory | PASS |
| R156 | “Allow updating business name, business description, contact info, and profile image.” | Seller/profile | Both | Seller can update all named fields on own profile. | 325–328 | Mandatory | PASS |
| R157 | Admin overview `/dashboard/admin`: “Total Users.” | Admin/analytics | Both | Aggregate user total displayed. | 329–339 | Mandatory | PASS |
| R158 | Admin overview: “Total Sellers (pending + approved).” | Admin/analytics | Both | Seller total includes pending and approved. | 329–339 | Mandatory | PASS |
| R159 | Admin overview: “Total Listings (active, pending, sold).” | Admin/analytics | Both | Listing totals for statuses displayed. | 329–339 | Mandatory | PASS |
| R160 | Admin overview: “Total Orders.” | Admin/analytics | Both | Order total displayed. | 329–339 | Mandatory | PASS |
| R161 | Admin overview: “Total Revenue.” | Admin/analytics | Both | Revenue total displayed. | 329–339 | Mandatory | PASS |
| R162 | Admin overview: “Monthly listing and order trends.” | Admin/analytics | Both | Monthly trends displayed. | 329–339 | Mandatory | PASS |
| R163 | “Use MongoDB aggregation pipelines for these statistics.” | Analytics | B | Admin overview statistics are generated using MongoDB aggregation. | 329–339 | Mandatory | PASS |
| R164 | Admin users `/dashboard/admin/users`: “View all user role accounts.” | Admin/users | Both | Admin can view all accounts. | 340–345 | Mandatory | PASS |
| R165 | “Search users by name or email.” | Admin/users | Both | Search works on either field. | 340–345 | Mandatory | PASS |
| R166 | “View user details and their orders.” | Admin/users | Both | User detail includes that user's orders. | 340–345 | Mandatory | PASS |
| R167 | “Ban or unban users.” | Admin/users | Both | Admin can toggle ban state. | 340–345 | Mandatory | PASS |
| R168 | “Promote a user to seller.” | Admin/users | Both | Admin can promote user to seller. | 340–345 | Mandatory | BLOCKED |
| R169 | Admin sellers `/dashboard/admin/sellers`: “View all seller role accounts.” | Admin/sellers | Both | Seller accounts listed. | 346–353 | Mandatory | PASS |
| R170 | “Filter by sellerStatus (pending, approved, rejected).” | Admin/sellers | Both | Filter supports each status. | 346–353 | Mandatory | PASS |
| R171 | “Review pending seller applications.” | Admin/sellers | Both | Pending applications can be inspected. | 346–353 | Mandatory | PASS |
| R172 | “Approve or reject seller applications.” | Admin/sellers | Both | Admin decision updates application and user as specified. | 346–353 | Mandatory | COMPLETE |
| R173 | “Suspend or ban approved sellers.” | Admin/sellers | Both | Admin can suspend/ban approved seller. | 346–353 | Mandatory | BLOCKED |
| R174 | “View each seller's listings and sales.” | Admin/sellers | Both | Seller detail exposes listings and sales. | 346–353 | Mandatory | PASS |
| R175 | Admin listings `/dashboard/admin/listings`: “View all listings across the platform.” | Admin/listings | Both | Admin sees all listings. | 354–360 | Mandatory | PASS |
| R176 | “Search, filter, and sort listings.” | Admin/listings | Both | All three operations work. | 354–360 | Mandatory | PASS |
| R177 | “Approve or reject pending listings.” | Admin/listings | Both | Admin can decide pending listings. | 354–360 | Mandatory | PASS |
| R178 | “Feature or unfeature listings.” | Admin/listings | Both | Admin can toggle featured state. | 354–360 | Mandatory | PASS |
| R179 | “Remove inappropriate listings.” | Admin/listings | Both | Admin can remove inappropriate listing. | 354–360 | Mandatory | PASS |
| R180 | Admin categories `/dashboard/admin/categories`: “Provide full CRUD on categories.” | Admin/categories | Both | Admin can create/read/update/delete categories subject to constraint. | 361–365 | Mandatory | PASS |
| R181 | Category fields: “name, description, image, isActive.” | Admin/categories | Both | Form/schema includes four specified fields. | 361–365 | Mandatory | PASS |
| R182 | “Prevent deletion of categories that have listings attached.” | Admin/categories | B | Delete is rejected/prevented while attached listings exist. | 361–365 | Mandatory | PASS |
| R183 | Admin orders `/dashboard/admin/orders`: “View all orders across the platform.” | Admin/orders | Both | All orders accessible to admin. | 366–372 | Mandatory | PASS |
| R184 | “Search by order ID or user.” | Admin/orders | Both | Search accepts order ID and user. | 366–372 | Mandatory | PASS |
| R185 | “Filter by status, payment status, and date.” | Admin/orders | Both | All listed filters work. | 366–372 | Mandatory | PASS |
| R186 | “View order details.” | Admin/orders | Both | Admin can open details. | 366–372 | Mandatory | PASS |
| R187 | “Handle refund requests.” | Admin/orders/payments | Both | Admin can process/handle refund requests; policy details unspecified. | 366–372 | Mandatory | BLOCKED |
| R188 | Admin transactions `/dashboard/admin/transactions`: “View all payment transactions.” | Admin/payments | Both | Admin can view all payment records. | 373–376 | Mandatory | PASS |
| R189 | “Show transaction ID, order ID, buyer, seller, amount, method, and status.” | Admin/payments | F | Transaction view displays each named value. | 373–376 | Mandatory | PASS |
| R190 | “Monitor platform-wide revenue.” | Admin/analytics | Both | Platform-wide revenue is visible to admin. | 373–376 | Mandatory | PASS |
| R191 | Admin reviews `/dashboard/admin/reviews`: “View all reviews across the platform.” | Admin/reviews | Both | Admin can view all reviews. | 377–380 | Mandatory | PASS |
| R192 | “Remove abusive or fraudulent reviews.” | Admin/reviews | Both | Admin can remove reviews identified as abusive/fraudulent. | 377–380 | Mandatory | PASS |

### Orders, payments, quality, security, AI, search, analytics, and stack

| ID | Exact requirement | Module / role | Side | Acceptance criteria | Source | Priority | Status |
|---|---|---|---|---|---|---|---|
| R193 | “Integrate Stripe or SSLCommerz to handle online payments.” | Payments | Both | At least one named gateway is integrated. | 381–407 | Mandatory | PASS |
| R194 | Checkout: “A buyer selects a listing and clicks Buy Now.” | Payments/orders | F | Listing exposes Buy Now for eligible buyer. | 383–395 | Mandatory | PASS |
| R195 | “The buyer is redirected to the checkout page and confirms the shipping details.” | Checkout | Both | Checkout confirms shipping details before gateway. | 383–395 | Mandatory | PASS |
| R196 | “The buyer is redirected to the payment gateway.” | Payments | Both | Checkout initiates gateway redirect. | 383–395 | Mandatory | PASS |
| R197 | “After successful payment, the gateway returns to the backend callback route.” | Payments | B | Gateway callback reaches backend route. | 383–395 | Mandatory | PASS |
| R198 | “The backend verifies the payment response server-side.” | Payments | B | Backend verifies gateway response before success state. | 383–395 | Mandatory | PASS |
| R199 | “A payment record is created in the payments collection with a unique transaction ID.” | Payments/database | B | Successful payment persists record with unique ID. | 383–395 | Mandatory | PASS |
| R200 | “The related order is updated with paymentStatus: paid and status: confirmed.” | Payments/orders | B | Verified success sets both fields exactly. | 383–395 | Mandatory | PASS |
| R201 | “The seller receives the order in their dashboard.” | Orders/seller | Both | Paid confirmed order appears to its seller. | 383–395 | Mandatory | PASS |
| R202 | “The seller ships or delivers the product and marks the order as shipped.” | Orders/seller | Both | Seller ships/delivers and marks shipped. | 383–395 | Mandatory | PASS |
| R203 | “The buyer marks the order as delivered.” | Orders/buyer | Both | Buyer can mark received order delivered. | 383–395 | Mandatory | PASS |
| R204 | “The buyer can now leave a review.” | Reviews | Both | Review enabled after delivery. | 383–395 | Mandatory | PASS |
| R205 | “Store transaction information in the payments collection.” | Payments | B | Transaction data persists in payments collection. | 396–407 | Mandatory | PASS |
| R206 | “Generate a unique transaction ID for every payment.” | Payments | B | Every payment transaction ID is unique. | 396–407 | Mandatory | PASS |
| R207 | “Maintain payment statuses: pending, paid, failed, refunded.” | Payments | B | Payment status supports all four values. | 396–407 | Mandatory | PARTIAL |
| R208 | “Prevent duplicate payment processing for the same order.” | Payments | B | Repeated attempt cannot process same order twice. | 396–407 | Mandatory | PASS |
| R209 | “Verify all payment responses on the backend.” | Payments | B | No client-only payment response is trusted. | 396–407 | Mandatory | PASS |
| R210 | “Only update payment status after successful server-side verification.” | Payments | B | Status is not marked paid absent backend verification. | 396–407 | Mandatory | PASS |
| R211 | “Display payment history in the user, seller, and admin dashboards.” | Payments/dashboards | Both | Each role dashboard exposes its permitted payment history. | 396–407 | Mandatory | PASS |
| R212 | “The backend must retrieve the final amount from the database and never trust frontend-supplied values.” | Payments | B | Charged amount is server-derived from database; client amount is ignored. | 396–407 | Mandatory | PASS |
| R213 | “Customers must not be able to initiate payment for cancelled or invalid orders.” | Payments | B | Payment initiation rejects cancelled/invalid order. | 396–407 | Mandatory | PASS |
| R214 | “Prevent multiple successful payments against the same order.” | Payments | B | At most one successful payment per order. | 396–407 | Mandatory | PASS |
| R215 | AI feature “named Bechedaw Assistant.” | AI | F | Assistant is named Bechedaw Assistant. | 468–490 | Mandatory | PASS |
| R216 | AI technology: “Google Gemini API (default). Students may use any other suitable AI provider (for example, OpenAI or Anthropic) if they prefer.” | AI | B | Gemini or another suitable provider powers assistant. | 468–490 | Mandatory | PASS |
| R217 | “A conversational chat interface on the frontend.” | AI | F | User can converse through chat interface. | 474–486 | Mandatory | PASS |
| R218 | Users can describe desired product (example: “I need a used iPhone under 30,000 BDT in Dhaka”). | AI | F | Free-form product request can be submitted. | 474–486 | Mandatory | PASS |
| R219 | “The AI should analyze the request and recommend suitable listings from the actual platform data.” | AI/listings | Both | Recommendations are selected from real platform listing records. | 474–486 | Mandatory | PASS |
| R220 | “The AI can suggest categories and help users understand listing conditions, pricing, and buying/selling processes.” | AI | Both | Assistant handles category, condition, pricing, and process questions. | 474–486 | Mandatory | PASS |
| R221 | “The AI should answer frequently asked questions about buying, selling, payments, and reviews.” | AI | Both | FAQ questions in all four topics receive answers. | 474–486 | Mandatory | PASS |
| R222 | “The AI must not invent listings, prices, or availability.” | AI/security | B | Assistant only asserts listing facts grounded in platform data. | 474–486 | Mandatory | PASS |
| R223 | “The chat interface must include loading indicators.” | AI/loading | F | Chat shows loading state while waiting. | 474–486 | Mandatory | PASS |
| R224 | “Handle API errors gracefully.” | AI/errors | Both | AI provider/API failures yield graceful user-facing state. | 474–486 | Mandatory | PASS |
| R225 | “AI API keys must be stored in backend environment variables only.” | AI/security | B | Key is server environment-only, never shipped to frontend. | 486–490 | Mandatory | PASS |
| R226 | “All AI calls must be routed through the backend.” | AI/security | B | Browser calls application backend, which calls provider. | 486–490 | Mandatory | PASS |
| R227 | “The assistant should only receive platform data that is safe to expose.” | AI/security | B | Private/sensitive fields are excluded from AI context. | 486–490 | Mandatory | PASS |
| R228 | Search: “Search listings by title and description.” | Search | Both | Backend query matches title and description. | 491–504 | Mandatory | PASS |
| R229 | “Filter listings by category.” | Search | Both | Category filter works server-side. | 491–504 | Mandatory | PASS |
| R230 | “Filter listings by price range (min and max).” | Search | Both | Min/max price filters work server-side. | 491–504 | Mandatory | PASS |
| R231 | “Filter listings by condition.” | Search | Both | Condition filter works server-side. | 491–504 | Mandatory | PASS |
| R232 | “Filter listings by location.” | Search | Both | Location filter works server-side. | 491–504 | Mandatory | PASS |
| R233 | “Sort listings by price (Low to High and High to Low).” | Search | Both | Both price sort directions work. | 491–504 | Mandatory | PASS |
| R234 | “Sort listings by newest and by popularity (views).” | Search | Both | Newest and views sort modes work. | 491–504 | Mandatory | PASS |
| R235 | “Implement pagination. ( Minimum in 2 page)” | Search | Both | Search results paginate across at least two pages when enough results exist. | 491–504 | Mandatory | PASS |
| R236 | “All search, filtering, sorting, and pagination must be handled through backend API queries using MongoDB query operators, not by filtering already-loaded frontend data.” | Search | B | API/database performs all search/filter/sort/pagination; frontend does not filter loaded result set as substitute. | 491–504 | Mandatory | PASS |
| R237 | “Generate and maintain authentication tokens using BetterAuth.” | JWT/RBAC | Both | BetterAuth generates/maintains tokens. | 505–518 | Mandatory | Not Started |
| R238 | “Send the appropriate token with protected API requests.” | JWT/RBAC | F | Protected requests include required token. | 505–518 | Mandatory | Not Started |
| R239 | “Verify JWT tokens on the Express backend using a secure verification method compatible with BetterAuth.” | JWT/RBAC | B | Express securely verifies compatible token. | 505–518 | Mandatory | Not Started |
| R240 | “Implement middleware to verify authenticated users.” | JWT/RBAC | B | Auth middleware gates protected APIs. | 505–518 | Mandatory | Not Started |
| R241 | “Implement role-based middleware for Admin, User, and Seller.” | JWT/RBAC | B | Middleware checks all three roles. | 505–518 | Mandatory | Not Started |
| R242 | “Enforce that pending sellers cannot access seller-only APIs.” | JWT/RBAC | B | Pending seller rejected by seller API guard. | 505–518 | Mandatory | Not Started |
| R243 | “Prevent users from accessing resources belonging to other users or other sellers.” | JWT/RBAC | B | Ownership checks reject cross-account access. | 505–518 | Mandatory | Not Started |
| R244 | “Ensure protected APIs cannot be accessed by modifying frontend routes or request payloads.” | JWT/RBAC | B | Server enforces authorization regardless of client edits. | 505–518 | Mandatory | Not Started |
| R245 | “Calculate total listings, orders, and revenue per seller.” | Analytics | B | Aggregated per-seller values available. | 519–531 | Mandatory | PASS |
| R246 | “Calculate monthly revenue trends.” | Analytics | B | Monthly revenue series is generated. | 519–531 | Mandatory | PASS |
| R247 | “Calculate the distribution of listing statuses (active, pending, sold).” | Analytics | B | Counts/distribution for each named status generated. | 519–531 | Mandatory | PASS |
| R248 | “Display the most popular categories by listing count.” | Analytics | Both | Categories ranked/displayed by listing count. | 519–531 | Mandatory | PASS |
| R249 | “Display monthly order trends.” | Analytics | Both | Monthly order trend displayed. | 519–531 | Mandatory | PASS |
| R250 | “Generate platform-wide statistics for the Admin dashboard.” | Analytics | B | Platform-wide admin stats generated. | 519–531 | Mandatory | PASS |
| R251 | “Generate pending seller application counts and approval trends.” | Analytics | B | Pending count and approval trend generated. | 519–531 | Mandatory | PASS |
| R252 | “Use aggregation operators such as $match, $group, $project, $lookup, and $sort.” | Analytics | B | Aggregation implementation uses named operators as appropriate. | 519–531 | Mandatory | PASS |
| R253 | “All statistics must be generated on the backend using aggregation pipelines, not calculated on the frontend.” | Analytics | B | Stats are backend aggregation outputs, not frontend-derived totals. | 519–531 | Mandatory | PASS |
| R254 | Frontend: “Next.js (App Router).” | Technology | F | Frontend uses Next.js App Router. | 532–538 | Mandatory | Not Started |
| R255 | UI choice: “HeroUI / DaisyUI / ShadCN UI.” | Technology | F | Use one listed UI library. | 532–538 | Mandatory | Not Started |
| R256 | “TypeScript / JavaScript.” | Technology | Both | Implement in TypeScript or JavaScript. | 532–547 | Mandatory | Not Started |
| R257 | “Tailwind CSS.” | Technology | F | Tailwind CSS used. | 532–538 | Mandatory | Not Started |
| R258 | “Framer Motion / Motion.” | Technology | F | Use Framer Motion or Motion (also R106). | 532–538 | Mandatory | Not Started |
| R259 | Authentication stack: “BetterAuth.” | Technology | Both | BetterAuth used. | 539–542 | Mandatory | Not Started |
| R260 | “MongoDB Adapter.” | Technology | B | BetterAuth configured with MongoDB adapter. | 539–542 | Mandatory | Not Started |
| R261 | “JWT with Role-Based Authentication.” | Technology | Both | JWT and RBAC implemented. | 539–542 | Mandatory | Not Started |
| R262 | Backend: “Express.js.” | Technology | B | Backend is Express.js. | 543–547 | Mandatory | Not Started |
| R263 | “MongoDB.” | Technology | B | MongoDB is the database. | 543–547 | Mandatory | Not Started |
| R264 | “Modular Pattern.” | Technology | B | Backend is structured in modules. | 543–547 | Mandatory | Not Started |
| R265 | Payment method: “Stripe / SSLCommerz.” | Technology | Both | Stripe or SSLCommerz is used. | 548–549 | Mandatory | Not Started |
| R266 | AI: “Google Gemini API (or any other suitable AI provider).” | Technology | B | Suitable AI provider is integrated. | 550–551 | Mandatory | PASS |
| R267 | Submission: “Admin Email.” | Submission | N/A | Admin email supplied. | 552–557 | Mandatory | BLOCKED |
| R268 | Submission: “Admin Password.” | Submission | N/A | Admin password supplied securely as submission credential. | 552–557 | Mandatory | BLOCKED |
| R269 | Submission: “Live Site Link.” | Submission | N/A | Live URL supplied. | 552–557 | Mandatory | BLOCKED |
| R270 | Submission: “GitHub Repository (Server).” | Submission | N/A | Server repository URL supplied. | 552–557 | Mandatory | BLOCKED |
| R271 | Submission: “GitHub Repository (Client): Optional.” | Submission | N/A | Client repository URL supplied if requested/available; source labels optional. | 552–557 | Optional | BLOCKED |
| R272 | “Add a minimum of 2-5 optional requirements” for distinction; “These will not carry any marks.” | Optional scope | Both | Choose 2–5 distinction items if pursuing distinction; no marks attributed. | 557–559 | Optional | Not Started |
| R273 | Optional: “Real-Time Messaging: In-app chat between buyer and seller on a listing.” | Optional feature | Both | In-app buyer/seller listing chat if selected. | 560–566 | Optional | Not Started |
| R274 | Optional: “Wishlist / Save for Later: Save favorite listings to view and buy later (already included in the buyer dashboard; extend with notifications on price drops).” | Optional feature | Both | Wishlist save/view/buy is separately referenced as existing mandatory dashboard capability; price-drop notifications are optional extension. | 560–566 | Optional | Not Started |
| R275 | Optional: “PDF Invoice / Receipt Generation: Downloadable PDF receipts for successful orders.” | Optional feature | Both | Successful order receipt is downloadable PDF if selected; distinguish from R127 receipt button. | 560–566 | Optional | Not Started |
| R276 | Optional: “Featured Listings: Sellers can promote a listing for higher visibility.” | Optional feature | Both | Seller can promote listing if selected; admin feature/unfeature is separately mandatory. | 560–566 | Optional | Not Started |
| R277 | Optional: “Email Notifications: Automated email notifications for order confirmations, payment success, listing approvals, and seller application decisions.” | Optional feature | Both | Automated emails for all four events if selected. | 560–566 | Optional | Not Started |
| R278 | “Three roles exist: Admin, User, and Seller. RBAC must strictly separate them.” | Roles | Both | Exactly these roles have strictly separated permissions. | 567–581 | Mandatory | Not Started |
| R279 | “A new user can register as either a Buyer (User) or a Seller. Seller accounts require admin approval before listing products.” | Registration/seller | Both | Both registration choices work; seller cannot list until approved. | 567–581 | Mandatory | Not Started |
| R280 | “An existing user can apply to become a seller through the Become a Seller page.” | Seller application | Both | Existing user can submit upgrade application. | 567–581 | Mandatory | PASS |
| R281 | “A listing must go through the admin approval process before appearing in the public marketplace.” | Listings/moderation | Both | Pending listing hidden; only after approval appears publicly. | 567–581 | Mandatory | PASS |
| R282 | “Orders move through the status flow: pending, confirmed, shipped, delivered, or cancelled/refunded.” | Orders | B | Order transitions support stated lifecycle, with refund ambiguity retained. | 567–581 | Mandatory | PARTIAL |
| R283 | “Payment status is managed separately from order status.” | Orders/payments | B | Separate fields and independent payment/order status values exist. | 567–581 | Mandatory | PASS |
| R284 | “A review can only be submitted for a delivered order, and only once per order.” | Reviews | Both | Server accepts only delivered order and enforces one review/order. | 567–581 | Mandatory | PASS |
| R285 | “Admin must be able to ban users, suspend sellers, verify accounts, and manage all listings.” | Admin | Both | Admin can perform all four operations. “Verify accounts” scope is unclear. | 567–581 | Mandatory | PARTIAL |
| R286 | “Prevent duplicate payments, duplicate reviews, and unauthorized actions at all levels.” | Security | Both | Duplicate payment/review and unauthorized actions are rejected server-side. | 567–581 | Mandatory | Not Started |
| R287 | “Implement skeleton loaders or spinners while fetching data.” | Loading | F | Fetching states show skeleton or spinner. | 411–415 | Mandatory | PASS |
| R288 | “Display loading states during authentication.” | Loading/auth | F | Authentication operations show visible loading state. | 411–415 | Mandatory | PASS |
| R289 | “Display loading states during listing creation.” | Loading/listings | F | Listing create operation shows visible loading state. | 411–415 | Mandatory | PASS |
| R290 | “Display loading states during payment processing.” | Loading/payments | F | Payment processing shows visible loading state. | 411–415 | Mandatory | PASS |
| R291 | “Avoid blank screens during data loading.” | Loading | F | Loading page/section is never blank while data is pending. | 411–415 | Mandatory | PASS |
| R292 | “Create a custom 404 Not Found page.” | Errors/routes | F | Unknown route renders custom 404. | 416–420 | Mandatory | PASS |
| R293 | “Create a meaningful unauthorized access page.” | Errors/auth | F | Unauthorized access renders meaningful page. | 416–420 | Mandatory | PASS |
| R294 | “Display user-friendly error messages when API requests fail.” | Errors | F | API failure is presented in user-friendly language. | 416–420 | Mandatory | PASS |
| R295 | “Provide a button to return to the homepage.” | Errors | F | Error pages provide working home button. | 416–420 | Mandatory | PASS |
| R296 | “Validate all forms on both frontend and backend.” | Validation/security | Both | Every form validates client- and server-side. | 421–425 | Mandatory | PASS |
| R297 | “Display meaningful validation messages.” | Validation | F | Invalid form fields have meaningful feedback. | 421–425 | Mandatory | PASS |
| R298 | “Validate price … for listings.” | Listing validation | Both | Invalid listing price is rejected. | 421–425 | Mandatory | PASS |
| R299 | “Validate … images … for listings.” | Listing validation | Both | Invalid/missing listing images are rejected according to defined field requirements; exact constraints unspecified. | 421–425 | Mandatory | PASS |
| R300 | “Validate … category selection for listings.” | Listing validation | Both | Invalid/missing category selection is rejected. | 421–425 | Mandatory | PASS |
| R301 | “Ensure prices cannot be manipulated from the frontend.” | Payments/security | B | Server uses validated database price and rejects client price tampering. | 421–425 | Mandatory | PASS |
| R302 | “Display toast notifications for successful and failed operations.” | Notifications | F | Success and failure operations display toast feedback. | 426–432 | Mandatory | PASS |
| R303 | “Notify sellers when their listing is approved or rejected.” | Notifications/listings | Both | Seller receives each listing decision notification. | 426–432 | Mandatory | PASS |
| R304 | “Notify users when their seller application is approved or rejected.” | Notifications/seller application | Both | Applicant receives approval and rejection notification. | 426–432 | Mandatory | COMPLETE |
| R305 | “Notify sellers when an order is placed.” | Notifications/orders | Both | Order placement generates seller notification. | 426–432 | Mandatory | PASS |
| R306 | “Notify buyers when a payment is successful.” | Notifications/payments | Both | Verified successful payment generates buyer notification. | 426–432 | Mandatory | PASS |
| R307 | “Display order status updates in the dashboard.” | Notifications/orders | F | Dashboard reflects current order status changes. | 426–432 | Mandatory | PASS |
| R308 | “The website must work on mobile, tablet, and desktop devices.” | Responsive design | F | Pages are usable at mobile, tablet, and desktop sizes. | 433–436 | Mandatory | PASS |
| R309 | “Dashboard tables must remain usable on smaller screens.” | Responsive dashboards | F | Dashboard tables remain operable on small viewport. | 433–436 | Mandatory | PASS |
| R310 | “Forms, cards, charts, and navigation must adapt to different screen sizes.” | Responsive design | F | Each named component adapts across screen sizes. | 433–436 | Mandatory | PASS |
| R311 | “Create a unique visual identity for Bechedaw.com.” | UI/UX | F | Site has distinctive brand identity. | 437–449 | Mandatory | PASS |
| R312 | “Use a professional color palette suitable for a modern marketplace.” | UI/UX | F | Palette is professionally applied and marketplace-appropriate. | 437–449 | Mandatory | PASS |
| R313 | “Maintain consistent typography and spacing.” | UI/UX | F | Typography and spacing are consistent throughout. | 437–449 | Mandatory | PASS |
| R314 | “Use the same button styles throughout the website.” | UI/UX | F | Shared button styling is consistent across pages. | 437–449 | Mandatory | PASS |
| R315 | “Keep the navbar logo and headings consistent across all pages.” | UI/UX | F | Logo and heading treatment are consistent. | 437–449 | Mandatory | PASS |
| R316 | “Use grid layouts with equal image dimensions.” | UI/UX | F | Relevant grids use equal image dimensions. | 437–449 | Mandatory | PASS |
| R317 | “Keep all cards equal in height and width, especially listing and category cards.” | UI/UX | F | Cards align to equal dimensions, especially named cards. | 437–449 | Mandatory | PASS |
| R318 | “Use high-quality images relevant to products and community life.” | UI/UX | F | Images are high-quality and relevant. | 437–449 | Mandatory | PASS |
| R319 | “Avoid excessive gradients, unnecessary animations, and cluttered layouts.” | UI/UX | F | Design avoids excess gradients, unnecessary motion, and clutter. | 437–449 | Mandatory | PASS |
| R320 | “Use consistent border radius, shadows, and spacing.” | UI/UX | F | Radius, shadows, spacing are consistent. | 437–449 | Mandatory | PASS |
| R321 | “Make all pages responsive.” | Responsive design | F | All pages are responsive. | 437–449 | Mandatory | PASS |
| R322 | “Use the new X logo instead of the old Twitter bird.” | UI/footer | F | Social icon uses current X logo. | 437–449 | Mandatory | PASS |
| R323 | “Provide appropriate hover effects and interaction feedback.” | UI/UX | F | Interactive elements provide hover/interaction feedback. | 437–449 | Mandatory | PASS |
| R324 | “Responsive dashboard sidebar and navigation.” | Dashboard UI | F | Sidebar/navigation respond to viewport size. | 450–460 | Mandatory | PASS |
| R325 | “Consistent color theme across all three dashboards.” | Dashboard UI | F | Admin/user/seller dashboards share theme. | 450–460 | Mandatory | PASS |
| R326 | “Full-width dashboard layout.” | Dashboard UI | F | Dashboard uses full-width layout. | 450–460 | Mandatory | PASS |
| R327 | “Charts and graphs for data visualization.” | Dashboard UI | F | Dashboard statistics include charts/graphs. | 450–460 | Mandatory | PASS |
| R328 | “User profile section in the header.” | Dashboard UI | F | Dashboard header displays user profile section. | 450–460 | Mandatory | PASS |
| R329 | “Consistent table and card designs.” | Dashboard UI | F | Dashboard tables/cards use consistent designs. | 450–460 | Mandatory | PASS |
| R330 | “Search and filter sections where applicable.” | Dashboard UI | F | Applicable dashboard lists expose search/filter controls. | 450–460 | Mandatory | PASS |
| R331 | “Proper empty states and loading states.” | Dashboard UI | F | Dashboard sections show appropriate empty and loading states. | 450–460 | Mandatory | PASS |
| R332 | “Confirmation dialogs for important actions such as deleting listings or cancelling orders.” | Dashboard UI | F | Confirm dialog precedes important destructive actions named. | 450–460 | Mandatory | PASS |
| R333 | “Do not directly copy their layouts or designs.” | Originality/design | F | Reference sites inform understanding only; their layouts/designs are not directly copied. | 66–71 | Mandatory | PASS |
| R334 | “Use these platforms as references for understanding listing presentation, category structure, and marketplace UX.” | Design reference | F | Listed reference sites are considered for those three stated aspects without copying their designs. | 66–71 | Mandatory | PASS |

## B. Business Workflow Map

### Registration and seller approval

1. Visitor registers with name, email, password, profile image and Buy/Sell selection [R053]. Required fields, unique email and password rules apply [R057–R060].
2. Buy creates active `role=user` account [R054]. Sell creates `role=seller`, `sellerStatus=pending`; login is allowed but listing creation/seller APIs are blocked [R055–R056, R075].
3. Admin reviews seller request and approves/rejects [R068, R172]. Approval sets `role=seller`, `sellerStatus=approved` [R069]. Rejection leaves upgrade applicant a user and sends notification [R070].
4. Existing user can submit business name, description and NID/document; create pending seller application [R066–R067, R280]. Existing application status is shown; approval redirects to seller dashboard [R131–R133].
5. Admin can promote an existing user [R168]. How promotion relates to seller application/status is unresolved (§4).

### Listing creation and moderation

1. Approved seller enters create-listing form with title, description, category, condition, price, location, images [R146]; listing field validation applies [R296–R300].
2. Listing is stored as `pending` [R147].
3. Admin reviews and approves/rejects [R177]; approved listings become publicly visible [R003, R281]. Admin may feature/unfeature or remove inappropriate listings [R178–R179]. Seller receives listing decision notification [R303].

### Purchase, payment, shipment, delivery, review, refund

1. Buyer chooses listing and Buy Now [R194]; checkout confirms shipping details [R195].
2. Buyer is redirected to Stripe or SSLCommerz [R193, R196]. Backend obtains final amount from database, disallows cancelled/invalid orders, and does not trust client amount [R212–R213].
3. Gateway returns to backend callback; backend verifies response [R197–R198]. Only verified success updates payment [R209–R210].
4. Payment record with unique transaction ID is saved; order becomes `paymentStatus=paid`, `status=confirmed` [R199–R200]. Duplicate processing/success is prevented [R208, R214]. Seller sees order [R201] and receives an order-placed notification [R305]; buyer receives payment-success notification [R306].
5. Seller ships/delivers and marks shipped [R202]; buyer marks delivered after receipt [R203]. Seller UI also says allow marking shipped and delivered [R152], a conflict needing clarification (§4).
6. Buyer may review only after delivery and at most once per order [R204, R129–R130, R284].
7. Admin handles refund requests [R187]. Order/payment status include refunded [R026–R027, R207, R282]; exact refund initiation, gateway call, and status transition are unspecified.

### Other workflows

- Login uses registered email/password; session persists reload; logout securely ends session [R061, R064–R065].
- Admin may ban/unban users, promote users, suspend/ban sellers, and manage listings [R167–R179, R285].
- Seller may edit/delete own listings; deleting must preserve order history; editing with confirmed orders needs defined guard [R144–R149].

## C. Database Audit

### Explicit logical collections and fields

| Collection | Exact fields / constraints specified | Relationships and notes |
|---|---|---|
| `users` | `_id, name, email, password, profileImage, phone, address, role (admin \| user \| seller), sellerStatus (pending \| approved \| rejected; only relevant when role = seller), businessName, businessDescription, isBanned, wishlist (array of listing IDs), createdAt, updatedAt` | Roles in one role field. Unique email [R058]. Seller functionality requires approved. Wishlist references listing IDs. Password storage format is not specified. |
| `categories` | `_id, name, description, image, isActive, createdAt` | Listings refer to category. Admin CRUD. Cannot delete while listings attached. |
| `listings` | `_id, title, description, images[], price, categoryId, condition (new \| like-new \| used \| refurbished), location, sellerId, status (pending \| approved \| rejected \| sold \| active), isFeatured, views, createdAt, updatedAt` | Seller/user owns listing; category association. Public listings require admin approval. Status overlap is unresolved. |
| `orders` | `_id, buyerId, sellerId, listingId, amount, status (pending \| confirmed \| shipped \| delivered \| cancelled \| refunded), paymentStatus (unpaid \| paid \| failed \| refunded), shippingAddress, createdAt, updatedAt` | References buyer user, seller user, listing. Payment status separate from order status. |
| `payments` | `_id, orderId, transactionId (unique), amount, method, status (pending \| paid \| failed \| refunded), gatewayResponse, createdAt` | References order; duplicate successful payment prevented. |
| `reviews` | `_id, orderId (unique), reviewerId, sellerId, listingId, rating (1-5), comment, createdAt` | References completed/delivered order; unique order enforces one review. |
| `sellerApplications` | `_id, userId, businessName, businessDescription, nidOrDocument, status (pending \| approved \| rejected), reviewedBy, reviewedAt, createdAt` | Dedicated auditable upgrade/application workflow. |

**Count mismatch:** The document asserts 8 collections, but enumerates numbers 1–6 and 8, with no collection 7. The seven visibly specified collections above are the only schema recorded. No eighth collection or fields are inferred. See A01.

**Constraints explicitly stated elsewhere:** unique user email; unique payment transaction ID; unique review order ID; review rating 1–5; valid enums listed above; no category deletion with attached listings; no duplicate payment per order; role/ownership protection. No additional indexes, requiredness, formats, image storage scheme, cascade behavior, or timestamps beyond the listed fields are assumed.

## D. Ambiguities and Conflicts

| ID | Exact source(s) | Issue | Recommended clarification (not assumed) |
|---|---|---|---|
| A01 | “The platform will use 8 MongoDB collections” (101–102), followed by visibly numbered collections 1–6 and 8 (103–131). | Seven collections are defined although eight are claimed; collection number 7 is skipped and sellerApplications is numbered 8. These are two aspects of the same omission/numbering discrepancy. | Identify the eighth collection and its purpose/fields, or correct the count/numbering to seven. Do not invent it. |
| A02 | Listing status enum has `approved` and `active` (113–115); home says featured approved listings (217–228); seller metrics include active/pending/sold (296–302); admin stats count active/pending/sold (331–339); challenge analytics active/pending/sold (522–525). | Relationship/transition between approved and active is not stated; status sets disagree across sections. | Clarify whether approval transitions to active, whether both are distinct, and which statuses are public/sellable/countable. |
| A03 | Example workflow: seller “ships or delivers” (63); seller dashboard permits “marking orders as shipped and delivered” (316–320); payment workflow seller “ships or delivers … and marks … shipped” then buyer marks delivered (393–395); buyer controls delivered in other sections (271, 275–277). | Responsibility for setting delivered conflicts; seller vs buyer delivery acknowledgment. | Confirm whether seller may mark delivered, whether only buyer confirms receipt, and what the seller “delivers” action means. |
| A05 | Order enum includes cancelled/refunded as statuses (118–120); final note says flow “cancelled/refunded” (574–576); payment has separate refunded status (119–120, 123–124); refund request handled by admin (366–372). | Whether `refunded` is a terminal order status, a payment-only status, or both; transition and gateway refund mechanics unspecified. | Define refund requester/approval, gateway operation, and resulting order/payment statuses. |
| A06 | Existing-user upgrade rejection “user stays as a user” (197–203); seller registration creates role seller with rejected sellerStatus possible (104–106); seller application status independently rejected (128–131). | Difference between rejected direct seller registration and rejected user upgrade is unclear; syncing user sellerStatus/application status unspecified. | Define post-rejection role/status and resubmission behavior for each path. |
| A07 | Admin can promote any existing user (49–54; admin users 340–345), while upgrade application requires admin review (197–203). | Does promotion bypass application/NID/document review? Required status/application record unknown. | Clarify whether promotion is a distinct bypass and what fields/status must be set. |
| A08 | Seller editing “Handle listings with existing confirmed orders carefully” (313–315). | No exact edit restrictions/behavior. | Define fields/actions blocked while confirmed order exists and whether listing returns to moderation. |
| A09 | Admin “Suspend or ban approved sellers” (346–353); users has only `isBanned` (103–106); final note requires “suspend sellers” (578–579). | No suspension field/status is specified. | Define whether suspension maps to `isBanned` or requires an additional specified field; do not invent schema. |
| A10 | “Admin must … verify accounts” (578–579). | No verification field, process, affected account types, or admin action detailed. | Define meaning/scope and persistence of account verification. |
| A11 | Wishlist is a `users` field and buyer dashboard displays wishlist count (103–106, 258–264), but no mandatory save/remove/view route appears; optional section calls wishlist already included and price-drop notifications an extension (560–563). | Baseline wishlist actions/UI and price-drop notification status are unclear. | Clarify mandatory wishlist behavior; treat price-drop notifications as optional per explicit optional-section wording. |
| A12 | Optional receipt generation (563), buyer orders says receipt download optional (270), order details says download for paid orders (278). | Existence/format is inconsistent: download button appears required, receipt downloading elsewhere optional, PDF optional. | Clarify mandatory receipt availability and whether PDF generation is optional. Preserve R119 optional and R127 mandatory button until clarified. |
| A13 | Admin manage categories says full CRUD, category fields omit `updatedAt` (361–365); global categories schema only has `createdAt` (107–110). | No category update timestamp specified; do not add one without approval. | Confirm schema remains exactly listed; no extra timestamp assumed. |
| A14 | Payment requirements allow Stripe or SSLCommerz (381–407; 548–549); AI says Gemini default but any suitable provider accepted (472–473, 550–551). | Choice is implementation discretion, not a conflict; environment/region specifics absent. | Select one supported provider during implementation; confirm account/credentials available. |
| A15 | “Minimum in 2 page” (501). | Could mean at least two pages of results, not page size/number parameter. | Interpret as pagination demonstrably spanning ≥2 pages when enough data; ask if a fixed page count is intended. |
| A16 | Listing condition enum includes `new`, `like-new`, `used`, `refurbished` (113–115), while product scope is pre-owned; no validation rule defining compatibility. | “new” is included despite pre-owned positioning. | Confirm whether new-condition listings are permitted (schema currently explicitly lists it). |
| A17 | Notification requirements (426–432) specify notification events, but channel/storage/delivery mechanism absent; email notification is separately optional (565–566). | In-app/toast/persistent notification semantics unclear; avoid treating optional email as mandatory. | Clarify expected channel and persistence; baseline notification event behaviors remain mandatory. |
| A18 | “Full CRUD on categories” (363–365), but deletion blocked with attached listings. | Full CRUD is constrained by explicit delete prohibition. | Treat delete as conditional; clarify whether deactivation is expected instead (not specified). |
| A19 | “Handle refund requests” (372) without refund workflow, permissions beyond admin, or eligibility. | Refund policy and timing undefined. | Define request creation, decision, gateway refund, and status outcomes. |
| A20 | `gatewayResponse` field (123–124), environment secrecy rules (77–79, 486–489). | Sensitivity/retention of raw gateway response is unspecified. | Define which response fields can be retained and protected; do not expose private data. |
| A21 | “Buyer reviews and rating-based seller trust scores” (32–39); review schema and rules (125–127, 279–282). | The assignment requires a rating-based seller trust score but does not specify its calculation, aggregation rules, or where/how it is displayed. | Clarify score formula/data treatment and display location. Do not invent a formula. |

### S4 implementation evidence and unresolved scope

- Verified commands: from `server/`, `npm run typecheck`, `npm run lint`, `npm run build`, and `npm run test:auth` all passed. The latter ran 8 tests: 8 passed, 0 failed, 0 skipped, including the MongoDB-backed seller governance workflow test.
- Verified commands: from `client/`, `npm run typecheck`, `npm run lint`, and `npm run build` passed. Client lint retains one pre-existing `<img>` warning in `client/components/auth/protected-route.tsx`; the build reports Next.js lockfile/workspace-root inference warning.
- `server/tests/seller-governance.integration.test.mjs` verifies submission and private document storage/access boundaries, pending/approved/rejected status visibility, admin user search/details/orders, user ban/unban and API denial, seller status filters/details/listings/sales, and transactional approval. It asserts the application record uses only the specified application fields plus approval review metadata and stores a generated private document reference in `nidOrDocument`.
- Document files are stored outside MongoDB in the configured `SELLER_DOCUMENT_DIR`; production must configure a durable private directory with restricted filesystem access and backups. The default is local private storage and is not appropriate for ephemeral production filesystems.
- Implemented approval only. Rejection and its required notification (R068/R070/R172) remain incomplete pending A06/A17: clarify rejection state/role/resubmission semantics and notification channel/persistence/delivery. Do not expose a rejection action until resolved.
- R168 is blocked by A07: clarify whether promotion bypasses application/document review and which records/status fields it must set. R173 is blocked by A09: define seller suspension representation and enforcement. The verification portion of R285 is blocked by A10: define verification scope, action, and persistence. R002 and R133 are partial: existing approved-seller API guards and approved-user redirect exist; the surrounding seller creation/access workflows and redirect behavior are not fully covered by this S4 change.
- S4 implementation and verification evidence is retained here; S5 evidence follows. Other requirement rows remain unverified and are not represented as complete.

### S5 implementation evidence and unresolved scope

- `server/tests/seller-governance.integration.test.mjs` was extended with MongoDB-backed S5 coverage: approved-seller create/list/get/edit/delete; authentication, approved-role and owner boundaries; pending/rejected invisibility; admin search/status filtering/price sorting; approval and rejection; public listing detail/image visibility after approval; feature/unfeature; historical order preservation on seller/admin listing removal; and category CRUD with delete blocked while referenced.
- Listing documents use the existing `listings` fields. Image file bytes are kept outside MongoDB in `LISTING_IMAGE_DIR`; only generated references are stored in `images[]`. Image retrieval is served only if a reference belongs to an approved listing. Production must configure durable private storage. No collection or listing schema fields were added.
- Moderation changes only pending listings to `approved` or `rejected`; public routes retain the existing `status=approved` rule. The distinct `approved`/`active` meanings and transitions remain unresolved under A02; this work does not synthesize active status.
- Listing edits are rejected when an order for the listing has `status=confirmed`. This conservative guard is not a defined edit workflow; R149 remains BLOCKED pending A08 clarification of fields/actions allowed while confirmed orders exist.
- Listing delete removes the listing document but does not update or delete orders. Integration coverage verifies historical order documents remain unchanged. Category delete checks for any listing reference and rejects deletion with HTTP 409.
- Verified after S5 changes: server `npm run typecheck`, `npm run lint`, `npm run build`, and `npm run test:auth`; client `npm run typecheck`, `npm run lint`, and `npm run build`. The latest `npm run test:auth` completed 8 tests with 8 passed, 0 failed, 0 skipped. Client lint has one existing `<img>` warning in `client/components/auth/protected-route.tsx`. Client build retains the workspace-root/lockfile warning caused by multiple lockfiles.
- R148 is PARTIAL because ordinary listing edits work, but confirmed-order edits are blocked under R149/A08. R149 is BLOCKED pending precise confirmed-order edit restrictions. A02 remains unresolved beyond this moderation implementation.

### S6 implementation evidence and unresolved scope

- `server/tests/orders-payments.integration.test.mjs` was extended with MongoDB-backed S6 coverage using mocked SSLCommerz sandbox endpoints (`globalThis.fetch` intercepts session creation, validation, and transaction-status query responses): buyer order creation and role/ownership scoping; listing-price amount integrity (client-supplied amount and payment status ignored); seller sales and seller-as-buyer purchases; admin order search/status/payment/date filters, order detail, transactions list and verified gross revenue; duplicate-payment prevention including sequential and concurrent pending-initiation races (one `201`, one `409`) with unique partial indexes for `pending` and `paid` attempts; payment initiation form fields and credential non-disclosure; server-side validated success callback; fail/cancel callbacks verified through the SSLCommerz transaction-status API (unverified `fail`/`cancel` POSTs leave payment/order state unchanged; a gateway-confirmed valid payment is not downgraded by a forged fail callback); paid-callback replay after shipment/delivery reports success and preserves `delivered` order status; receipt download ownership; seller `shipped` and buyer `delivered` transitions.
- Verified after S6 fixes: from `server/`, `npm run typecheck`, `npm run lint`, `npm run build`, and `npm run test:auth` passed (9 tests: 9 passed, 0 failed, 0 skipped). From `client/`, `npm run typecheck`, `npm run lint`, and `npm run build` passed. Client lint retains one pre-existing `<img>` warning in `client/components/auth/protected-route.tsx`; client build retains the multiple-lockfile workspace-root warning.
- SSLCommerz gateway calls are exercised only through mocked fetch responses in the integration test; no real sandbox or live SSLCommerz transaction was executed. Production payment verification and live credentials remain S11 (`R021` is still Not Started).
- Indexes: unique `payments.transactionId` (existing) and unique partial indexes on `payments.orderId` for `status:"paid"` (existing) and `status:"pending"` (new, `payments_order_pending_uidx`). No new collections or document fields were added. `gatewayResponse` stores only `{ verification: ... }` markers; raw gateway payloads and credentials are not persisted. Fail/cancel callbacks now query the SSLCommerz transaction-status API before changing state; unverifiable responses do not mutate payment or order status.
- Public listing responses now include `sellerId` so listing detail can hide Buy Now from anonymous visitors, non-buyer roles, and the listing owner. Listing detail and listing cards render prices in BDT (matching checkout, orders, receipts, and gateway charges). The order detail page includes a status timeline derived only from existing fields (`status`, `paymentStatus`, `createdAt`, `updatedAt`); per-transition timestamps are not stored in the `orders` schema and are not fabricated.
- `R187` is BLOCKED pending A19 (and A05): refund policy, transitions, and gateway mechanics are undefined, so no refund endpoint or admin action was added; admin order detail states refund processing is unavailable. `R282` (cancelled/refunded transitions) and `R207` (payment `refunded` write path) are PARTIAL for the same reason; no cancellation workflow exists (the test sets `cancelled` directly in MongoDB only to verify payment-initiation rejection). `R152` is PARTIAL: seller marks `shipped`, while seller-marked `delivered` is rejected pending A03. `R154` was PARTIAL pending S7 review actions in the shared purchase/order pages; those actions are implemented in the S7 evidence below.
- S6 rows marked PASS reflect the integration-test evidence above (with mocked SSLCommerz endpoints); review actions are implemented in the S7 evidence below.

### S7 implementation evidence and unresolved scope

- `server/tests/orders-payments.integration.test.mjs` was extended with MongoDB-backed S7 coverage: buyer delivery confirmation after shipment (`PATCH /api/orders/:id/delivered`, with seller-marked delivered rejected under A03); review rejection before delivery (`409`); review input validation (`400` for rating outside integer 1–5, non-numeric rating, blank comment, invalid order ID); role/ownership denials (admin `403`, non-buyer `404`, seller who is not the buyer `404`); review creation (`201`) persisting only the specified `reviews` fields (`_id, orderId, reviewerId, sellerId, listingId, rating, comment, createdAt`); duplicate review rejection (`409`) plus unique `reviews.orderId` index enforcement (`E11000`); buyer review history (`GET /api/reviews/mine`) scoped to the reviewer; order detail exposing the submitted review; admin review list with reviewer/seller/listing context and `403` for non-admin; admin removal (`DELETE /api/admin/reviews/:reviewId`) with `404` for a missing review and removal reflected in history and admin list.
- Verified after S7 changes: from `server/`, `npm run typecheck`, `npm run lint`, `npm run build`, and `npm run test:auth` passed (9 tests: 9 passed, 0 failed, 0 skipped). From `client/`, `npm run typecheck`, `npm run lint`, and `npm run build` passed. Client lint retains one pre-existing `<img>` warning in `client/components/auth/protected-route.tsx`; client build retains the multiple-lockfile workspace-root warning.
- Review API: `GET /api/reviews/mine` and `POST /api/reviews` are mounted under `/api/reviews` before existing testimonials; admin moderation is `GET /api/admin/reviews` and `DELETE /api/admin/reviews/:reviewId` on the existing admin router. New unique index `reviews.orderId` enforces one review per order. No schema fields, statuses, or assignment-external business rules were added; comment is required non-empty and limited to 1000 characters, and rating must be an integer 1–5.
- Client: buyer/seller order detail shows a review form for delivered orders without a review and displays the submitted review once present; new `/dashboard/user/reviews` shows buyer review history (buyer and seller roles); new `/dashboard/admin/reviews` provides admin review moderation with confirmation before removal and is linked in admin navigation. Seller dashboard links to buyer reviews. Existing order timeline, receipt, payment, and delivery behavior is unchanged.
- `R152` remains PARTIAL: seller marks `shipped`; seller-marked `delivered` remains rejected pending A03. `R187` refund handling remains BLOCKED under A19/A05; no refund or cancellation workflow was added. `R154` is PASS because seller purchases reuse the shared buyer order pages, now including the review action.
- S7 rows marked PASS reflect the integration-test evidence above; new UI pages are verified by client typecheck, lint, and production build, not browser/e2e tests.

### S8 implementation evidence and unresolved scope

- Backend: new `server/src/modules/dashboard/dashboard.routes.ts` mounted at `/api/dashboard`. `GET /api/dashboard/user` (buyer/seller roles, scoped to `request.authUser._id`) returns aggregation-derived total orders, total paid spend excluding cancelled/refunded orders, wishlist count, and the five most recent orders and reviews with listing/seller context. `GET /api/dashboard/seller` (approved seller only, scoped to the authenticated seller) returns listing totals (`total`, `active`, `approved`, `pending`, `sold`, `rejected`), raw listing status distribution, total received orders, verified paid sales revenue, pending shipments (paid `confirmed` orders), monthly revenue, and five most recent received orders. `GET /api/dashboard/admin` (admin only) returns platform totals (buyer users, sellers pending+approved with status breakdown, listing totals and status distribution, total orders, verified paid revenue), monthly listing/order/revenue trends, popular categories ranked by listing count, seller application counts with creation-month and reviewed-decision trends, and per-seller listings/orders/revenue from `sellerPerformance`.
- Aggregation/definitions: all statistics and monthly series are produced by MongoDB aggregation pipelines using `$match`, `$group`, `$project`, `$lookup`, `$unwind`, `$sort`, `$facet`, `$dateToString`, `$count`, `$sum`, `$cond`, `$size`, `$ifNull`, `$limit`, and `$round`. Monthly buckets use UTC `%Y-%m`. Revenue uses `payments.status = "paid"` (gross verified paid amounts), consistent with `GET /api/admin/transactions` `verifiedGrossRevenue`; seller and per-seller revenue joins paid payments to orders by seller. Admin dashboard/seller stats accept optional `from`/`to` query dates (`400` on invalid dates or reversed ranges) applied to each collection's `createdAt` (UTC; date-only `to` includes the full day); application decision trends filter by `reviewedAt`. No schema fields or status values were added. Under unresolved A02, `active` listing counts include statuses `approved` and `active`, while the raw `status` distribution is also returned; `approved` remains separately reported and no status transition is synthesized. `R190` continues to use the existing admin transactions revenue monitor and matches the dashboard total revenue in tests.
- Client: `client/components/auth/protected-route.tsx` now provides a responsive dashboard shell with sticky header, profile section, role-specific sidebar navigation (`Buyer`, `Seller`, `Admin`), mobile navigation drawer, sign-out, and the existing pending-seller status page; the separate admin nav bar was folded into this shell. New `client/components/dashboard/dashboard-overviews.tsx` provides buyer, seller, and admin overview dashboards with consistent stat cards, responsive monthly trend charts, listing-status breakdowns, popular categories, seller application trends, per-seller totals, loading skeletons, empty states, and error alerts. Frontend components render backend-provided totals and series; no totals are calculated from fetched records on the client.
- Tests: new `server/tests/dashboard-analytics.integration.test.mjs` seeds an isolated MongoDB database and verifies buyer totals/wishlist/recent ordering and isolation, seller listing/order/revenue/pending-shipment totals, trends, recent limits, admin platform totals, status distribution, category ranking, seller application counts/trends, per-seller performance, `from`/`to` date-range filtering and `400` validation, role boundaries (`401`/`403` for anonymous, wrong roles, and pending sellers), query-parameter data-scope resistance, and consistency with `/api/admin/transactions`.
- Verification after S8 changes: from `server/`, `npm run typecheck`, `npm run lint`, `npm run build`, and `npm run test:auth` passed (10 tests: 10 passed, 0 failed, 0 skipped). From `client/`, `npm run typecheck`, `npm run lint` (clean), and `npm run build` passed (existing multiple-lockfile workspace-root warning only). UI is verified by typecheck/lint/build, not browser/e2e tests.
- S8 profile verification (R134/R155/R156/R190): audited existing code first; R190 was already implemented by `GET /api/admin/transactions` (`verifiedGrossRevenue` from a paid-payments aggregation) and `/dashboard/admin/transactions`, and its consistency with dashboard total revenue is covered by the focused integration test. Missing profile functionality was added: `GET /api/users/me` now exposes existing schema fields `phone`, `address`, `businessName`, and `businessDescription`; new `PATCH /api/users/me/seller-profile` (approved seller only, own account only) validates and updates business name, business description, phone, address, and profile image without schema changes. New `/dashboard/user/profile` displays buyer profile information (R134); new `/dashboard/seller/profile` displays seller business and personal details (R155) and provides the update form (R156), with loading/error/success states and sidebar links. Focused tests in `server/tests/dashboard-analytics.integration.test.mjs` cover profile reads, seller update persistence, validation (`400`), role denials (`401`/`403`), data isolation, and R190 revenue monitoring. Focused verification passed: server `typecheck`, `lint`, `build`, and tests `auth.integration.test.mjs` + `dashboard-analytics.integration.test.mjs` (2/2); client `typecheck`, `lint` (clean), and `build` (31 pages; existing lockfile warning only).
- S9 AI Assistant verification: no existing AI/assistant code or configuration was present before this stage. Added backend-only Gemini integration in `server/src/modules/assistant/assistant.routes.ts` mounted at `POST /api/assistant/chat`; `server/src/config/env.ts` reads `GEMINI_API_KEY` and optional `GEMINI_MODEL` (default `gemini-2.5-flash`) from server environment only, and `server/.env.example` documents both. The browser calls only the Bechedaw backend; the backend calls Google Gemini REST `generateContent` with a 15-second timeout, 30 requests/minute per-client in-memory rate limit, trimmed 1?1,000 character message validation, bounded/sanitized history (max 10 user/assistant turns only), generic provider/network/malformed-response errors (no provider payload or key leakage), and a `503` graceful unavailable state when the key is not configured. Safe grounding context is built server-side from active categories (`id, name, description`) and approved listings in active categories (`id, title, description, price, category, condition, location, createdAt`) only; seller IDs, seller/user private fields, orders, payments, reviews, pending/rejected/sold listings, and inactive categories are excluded. The system prompt restricts claims and listing IDs to that catalog and requires a JSON reply plus ID list; the backend validates returned IDs against the catalog, deduplicates, caps recommendations at 6, and returns the real public catalog records. No schema or dependency changes were made.
- Frontend: new `/assistant` page and `client/components/assistant/assistant-chat.tsx` provide the conversational "Bechedaw Assistant" interface with free-form input, suggested prompts, message history, loading/typing indicator, validation and graceful error banner with retry, and real listing recommendation cards linking to listing details. `client/lib/public-api.ts` calls only the backend endpoint. The existing home "AI Shopping Assistant" benefit remains displayed in `WhyChooseUs` (with a "Try Bechedaw Assistant" call-to-action added), and the public header navigation includes an "AI Assistant" link.
- S9 tests: new `server/tests/assistant.integration.test.mjs` seeds an isolated MongoDB database and mocks only the external Gemini HTTP call. It covers missing-provider configuration, input validation/history bounds, backend-only provider request/model/key usage, safe grounding exclusions (private seller/buyer data, orders, pending/rejected/sold listings, inactive category/inactive-category listing), prompt/history mapping, validated/deduplicated/real-listing recommendations, key non-disclosure, FAQ-style conversation context, and graceful `502` handling for provider network errors, HTTP errors, invalid JSON, and empty candidates.
- S9 verification: focused `node --test tests/assistant.integration.test.mjs` passed (1/1); server `npm run typecheck`, `npm run lint`, and `npm run build` passed; client `npm run typecheck`, `npm run lint` (clean), and `npm run build` passed (32 pages, including `/assistant`; existing multiple-lockfile workspace-root warning only). UI is verified by typecheck/lint/build, not browser/e2e tests; real Gemini calls were not made because no live key was available in this environment, with the provider HTTP boundary mocked in integration tests.
- No new S8 blockers were introduced. Existing blockers remain: `R152` PARTIAL pending A03; `R187` BLOCKED under A19/A05; `R282`/`R207` PARTIAL because no refund/cancellation write path exists. Scope note: this S8 change covers `R109-R115`, `R137-R141`, `R157-R163`, `R190`, `R245-R253`, plus the explicitly verified profile rows `R134`/`R155`/`R156`; A02 status semantics remain unresolved, and buyer profile updating (`R135`) was not part of this verification scope and remains unverified.

### S10 implementation evidence and unresolved scope

- Existing S10 capabilities were verified before editing: the navbar desktop/mobile search form already routed to `/browse?q=…` (R036); the homepage already rendered dynamic featured listings with skeleton/empty/error states (R091–R092), dynamic categories/testimonials (R104), the seller CTA (R105), `motion/react` animations (R106), smooth scrolling and hover feedback (R107–R108); the footer already used the current X logo (R322); `/not-found.tsx` and `/unauthorized` already provided custom error/unauthorized pages with home buttons (R292–R293); the dashboard already had a responsive sidebar, charts, profile header, tables, and loading/empty states (R324–R331); and the assistant chat already had a typing indicator and graceful retry/error handling (R223–R224).
- Backend S10 additions: `GET /api/listings` now performs validated backend/MongoDB-driven search (`q` regex over title/description), active category, min/max price, condition, location, sort (`newest`, `price-asc`, `price-desc`, `views`, `popularity`), and page/limit pagination using Mongo filters/sort/skip/limit, returning `pagination` metadata and meaningful `400` errors for invalid parameters (R004, R228–R236). Listing create/edit validation requires title/description/location, a valid active category, allowed condition, finite non-negative price, and valid uploaded images (R298–R300). `PATCH /api/users/me` updates only the authenticated user's own existing `name`, `profileImage`, `phone`, and `address` fields with validation and unknown-field/role-escalation rejection (R135, R296–R297). New `GET /api/notifications` derives authenticated, role-scoped in-app notifications from existing listing, seller application, order, and paid-order records without adding collections/fields/statuses (R303–R306; A17 channel/persistence caveat). Admin category create/update validation requires name, description, image, and active flag (R296–R297). Existing order/payment logic already derives buyer order amounts from the server-side listing price, re-verified in S10 tests (R301).
- Frontend S10 additions: shared `client/lib/toast.ts`, `Toaster`, accessible `ConfirmDialog`, `Spinner`, and `NotificationBell`; server-driven browse/category filters, validation, skeleton loading, empty/error/retry states, and pagination; buyer profile editing (R135); toast/spinner/accessibility/meaningful validation and palette alignment across auth, become-seller/application, listing create/edit/delete, checkout/orders/payment returns/sales, reviews, admin listings/categories/users/sellers, and search forms (R287–R302). Destructive actions use `ConfirmDialog` (seller listing delete, admin listing/category/review removal, admin user ban/unban) and all `window.confirm` calls were removed (R332). The footer newsletter is an explicitly non-persisting preview; it gained client validation and toast/inline feedback while remaining honest that signups are not enabled and no email is stored (R296 qualification).
- Responsive/design QA: public and dashboard pages use responsive breakpoints, equal-height listing/category cards with consistent image aspect ratios, dashboard tables wrapped in horizontal scroll containers, mobile dashboard drawer navigation, consistent emerald/stone/warm-cream brand palette, shared radii/shadows/spacing, hover transitions, and reduced-motion support (R308–R321, R323–R331). No `teal-`/`slate-` theme remnants or `window.confirm` calls remain in client source. Logo/wordmark, X icon, charts, profile header, and consistent card/table treatments were verified by source inspection and production build (R311–R334).
- Focused test: new `server/tests/search-feedback.integration.test.mjs` uses an isolated MongoDB database and temp upload directory. It verifies title/description search, active-category filtering and inactive/invalid category handling, price/condition/location filters, all sort modes, ≥2-page pagination with disjoint pages/metadata and server-side subsetting, invalid-query `400`s, listing price/category/image/condition validation, admin category validation, authenticated own-profile updates plus isolation/role-escalation guards, and derived role-scoped notifications for listing approval/rejection, application approval/rejection fixtures, new seller order, and paid buyer order (including ordering and shape).
- Verification after S10 changes: from `server/`, `npm run typecheck`, `npm run lint`, `npm run build`, and `npm run test:auth` passed (12 tests: 12 passed, 0 failed, 0 skipped). From `client/`, `npm run typecheck`, `npm run lint` (clean), and `npm run build` passed (existing Next.js multiple-lockfile workspace-root warning only). No dependencies, MongoDB collections, or schema fields were added. UI/responsive/design checks are verified by source inspection, typecheck, lint, and production build, not browser/e2e or real-device testing.
- Status qualifications: `R304` is PARTIAL — approval notifications are derived and tested, and the read model handles rejected application fixtures, but the admin application rejection workflow itself remains blocked by A06 (`R68`/`R70`), so rejection cannot be triggered end-to-end. `R332` is PASS for all implemented destructive actions (including deleting listings); order cancellation has no workflow under A05/A19/`R282`, so no cancellation confirmation exists to test. `R296` covers all implemented data-submitting forms; the contact page intentionally has no form and the footer newsletter preview has no backend endpoint/storage. `R299` rejects missing/invalid listing images (JPEG/PNG/WebP MIME and file-signature checks) with exact constraints left open by the assignment. `R318`/`R333`/`R334` and the responsive/design rows rely on code inspection and build verification; human visual/originality review remains advisable. No new blockers were introduced; prior unresolved blockers and ambiguities remain recorded above.

### S11 implementation evidence and unresolved scope

- Git: initialized a local repository on `main` with `.gitignore` excluding dependencies, `.next/`, `dist/`, coverage, `*.tsbuildinfo`, `.env`/`.env.*` (except `.env.example`), `server/private-*` uploads, `.vercel/`, OS files, and logs. `git check-ignore` confirmed `server/.env`, `client/.env.local`, private upload paths, build outputs, and `node_modules` are ignored; tracked-file inspection found only `.env.example` files and no real `.env`, generated output, private upload, or secret. The initial repository history contains 21 commits touching `client/` and 16 commits touching `server/` with descriptive messages (requirement: >=20 client and >=12 server).
- README: updated `README.md` with project name, purpose, live URL/repository placeholders (not invented), test-credential handling without committed credentials, key features, npm packages used by both apps, local/production run commands, client/server environment variables, CORS/HTTPS/cookie deployment notes, persistent upload volumes, SSLCommerz live callback setup, Gemini backend-only setup, and verification commands. Live URL and Admin/User/Seller test credentials are not available in this workspace and are not fabricated, so `R010` is PARTIAL and `R267–R270` remain BLOCKED pending owner-supplied deployment/submission values (`R271` optional also no remote URL).
- Production configuration inspection: client uses only `NEXT_PUBLIC_API_BASE_URL` for configuration; no secrets are embedded in client source. Server reads `MONGODB_URI`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `CLIENT_ORIGIN`, `PORT`, `NODE_ENV`, `API_PUBLIC_URL`, `LISTING_IMAGE_DIR`, `SELLER_DOCUMENT_DIR`, `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_IS_LIVE`, `GEMINI_API_KEY`, and `GEMINI_MODEL` from environment variables; `.env.example` files document the required names with placeholders (`R011–R012` PASS). Local `server/.env` is ignored and has no real SSLCommerz/Gemini credentials, so live provider calls were not attempted.
- Local production smoke verification: ran the built server with `NODE_ENV=production` and configured `CLIENT_ORIGIN`/`BETTER_AUTH_URL` using temp persistent upload directories. Verified `/api/health` returns 200, CORS allows the configured origin (and does not reflect an unconfigured origin), preflight returns 204, unknown API route returns JSON 404, missing Gemini key returns graceful 503, and listing-image/seller-document storage writes and reads files in the configured directories. Separately ran the production Next.js server on port 3100 and fetched `/`, `/browse`, `/categories`, `/login`, `/register`, `/terms`, `/unauthorized`, `/dashboard/user`, `/dashboard/admin`, and `/assistant`; all returned HTTP 200. Existing isolated integration tests also passed against MongoDB and configured temp upload paths.
- Verification after S11 changes: `server/` `npm run typecheck`, `npm run lint`, `npm run check:config` (build plus MongoDB URI validation), and `npm run test:auth` passed (12 tests: 12 passed, 0 failed, 0 skipped); `client/` `npm run typecheck`, `npm run lint` (clean), and `npm run build` passed (production build generated all routes; only Next.js workspace-root/lockfile advisory warning). No production deployment, deployed-URL smoke test, live SSLCommerz transaction, or live Gemini call was performed because no hosted URL, production credentials, or remote repositories were supplied. `R016`/`R018–R020` are PARTIAL pending deployment verification; `R017`/`R021` are BLOCKED pending deployment and live payment configuration; `R013–R014` are PASS for source/theme consistency and build but human visual review remains advisable, and `R015` is PARTIAL because originality requires human review. Prior blockers/ambiguities remain unchanged.

## E. Optional Scope (verbatim distinctions)

1. **Google social login** — “Implement Google social login (optional).” (191–196; R062).
2. **Payment receipt download** — “Allow downloading a payment receipt (optional).” (265–272; R119). Note the separate mandatory paid-order download button in order details (R127), plus PDF option below.
3. Distinction section instructs: “Add a minimum of 2-5 optional requirements so that energetic students can differentiate their projects from others. These will not carry any marks.” (557–559; R272).
   - “Real-Time Messaging: In-app chat between buyer and seller on a listing.” (R273)
   - “Wishlist / Save for Later: Save favorite listings to view and buy later (already included in the buyer dashboard; extend with notifications on price drops).” The optional distinction is the price-drop notification extension; wishlist is also in schema/dashboard (R274).
   - “PDF Invoice / Receipt Generation: Downloadable PDF receipts for successful orders.” (R275)
   - “Featured Listings: Sellers can promote a listing for higher visibility.” Admin feature/unfeature is independently mandatory; seller promotion is optional (R276).
   - “Email Notifications: Automated email notifications for order confirmations, payment success, listing approvals, and seller application decisions.” (R277)
4. Optional client GitHub repository submission (R271).

## F. Dependency-aware Implementation Roadmap

Stages S4–S11 have verified implementation, verification, and deployment-readiness evidence recorded below; S12 retains planning status. Stage dependencies are planning dependencies, not added requirements. Every matrix ID appears in at least one stage below.

| Stage | Work and dependencies | Requirement IDs |
|---|---|---|
| S0 — Confirm scope and prepare delivery | Resolve A01–A03 and A05–A21 where possible; establish source-controlled client/server work, environment strategy, README/submission plan. | R009–R015, R022, R254–R271, R272–R277, R333–R334 |
| S1 — Architecture, data, and platform foundation | Implement specified collections/relationships/constraints; modular Express + MongoDB; Next App Router, selected UI library, Tailwind, motion; shared responsive shell. | R001, R006–R008, R022–R033, R043–R049, R052, R254–R266 |
| S2 — Authentication and authorization | BetterAuth/Mongo adapter, registration/login/session/logout, JWT verification, role and ownership middleware, protected pages/API, profile foundation and production refresh behavior. | R019–R020, R051–R075, R136, R237–R244, R259–R261, R278–R280, R285–R286 |
| S3 — Public discovery and homepage | Navbar/footer/public routes, homepage content, category navigation, dynamic featured approved listings, listing detail/public browsing, responsive UI. | R034–R050, R076–R108, R081–R092, R098–R103 |
| S4 — Seller applications and admin account governance | Application form/status/review/decision notification, admin promotion/ban/suspension/account-management workflows. Depends S2/S1. | R002, R066–R070, R131–R133, R164–R174, R280, R285 |
| S5 — Listings and moderation | Seller listing CRUD, validation, ownership, pending moderation, admin listing search/decisions/feature/remove, category CRUD constraints. Depends S4 approval. | R003, R142–R149, R175–R182, R281 |
| S6 — Orders, checkout and payment | Order creation/details/state, gateway integration/callback, verified payment persistence, amount integrity, idempotency, receipts/payment history and admin transaction/refund views. Depends S5 and S2. | R005, R116–R127, R150–R154, R183–R190, R193–R214, R282–R283 |
| S7 — Delivery and reviews | Shipment and delivery actions, timeline, buyer/seller purchase/sales views, review eligibility/uniqueness and admin moderation. Depends S6. | R120–R130, R150–R154, R191–R192, R203–R204, R284 |
| S8 — Dashboards and MongoDB analytics | Buyer/seller/admin overviews and role dashboards; buyer and seller profile displays/updates; backend aggregation for seller/platform/category/status/trends/application statistics and charts. Depends S1–S7 data. | R109–R115, R134, R136, R137–R141, R155–R163, R190, R245–R253 |
| S9 — AI Assistant | Backend-only provider/key, safe data grounding, actual-listing recommendations, conversational interface/loading/error handling. Depends S1/S5. | R008, R103, R215–R227, R266 |
| S10 — Search, validation, feedback and responsive QA | Backend search/filter/sort/pagination, cross-form validation, notifications, errors/loaders, responsive and design checks, confirmation dialogs. Depends S1–S7. | R004, R036, R091–R092, R104–R108, R117–R118, R135, R143, R146, R176, R184–R186, R223–R224, R228–R236, R287–R334 |
| S11 — Deployment and submission verification | Production CORS/routes/auth/payment checks, README, credentials, URLs/repositories, meaningful commit thresholds, live smoke tests and final coverage. Depends all prior stages. | R009–R021, R267–R271 |
| S12 — Optional distinction work | Select 2–5 optional items; implement only if selected and capacity allows. | R062, R119, R271–R277 |

**Roadmap integrity note:** R287–R332 explicitly cover quality, validation, notifications, responsive and UI/dashboard requirements from lines 411–460; all are mapped to S10. R333–R334 cover the reference-site requirements and map to S0/S10. The provided design resource URLs at lines 461–467 are references for optional inspiration rather than prescribed implementation requirements; they are not treated as feature requirements.

## G. Final Coverage Audit (current verified state)

| Measure | Result |
|---|---:|
| Assignment inspected | Yes — all 581 lines read |
| Matrix rows currently assigned IDs | 334 |
| Mandatory rows currently assigned | 325 |
| Optional rows currently assigned | 9 |
| Ambiguities recorded | 20 |
| Unmapped requirements | 0 identified in line-by-line section audit; source references 66–71 captured as R333 |
| Requirement-to-stage mapping | All IDs R001–R334 mapped to one or more stages (R333–R334 to S0 and S10) |
| Completion gate met | **Yes, with scope caveats listed below** |

### Section-by-section verification

| Assignment section / source lines | Coverage |
|---|---|
| Overview, business purpose, role model, example workflow (15–71) | Represented in R001–R008 and workflow map; reference/non-copy requirements R333–R334. |
| Marks, originality, README, environment, design expectations (72–86) | R009–R015; originality is qualitative and requires human review. |
| Deployment (87–99) | R016–R021. |
| Data design (100–139) | R022–R033; seven collections explicit, count conflict flagged. |
| Layout and pages (140–177) | R034–R051. |
| Authentication (178–209) | R052–R075. |
| Home (210–251) | R076–R108. |
| Dashboard shell and buyer/seller/admin features (252–380) | R109–R192. |
| Payments (381–407) | R193–R214. |
| Loading, errors, validation, notifications, responsive design (411–436) | R287–R310. |
| UI/dashboard design and design resources (437–467) | R311–R332; resource URLs recorded as references, not implementation requirements. |
| AI challenge (468–490) | R215–R227. |
| Search challenge (491–504) | R228–R236. |
| JWT challenge (505–518) | R237–R244. |
| Analytics challenge (519–531) | R245–R253. |
| Tech stack (532–551) | R254–R266. |
| Submission (552–557) | R267–R271. |
| Optional distinction (557–566) | R272–R277. |
| Important notes (567–581) | R278–R286. |

### Remaining scope caveats (not coverage blockers)

1. The source provides external design/documentation/resource URLs; design references are captured by R334 and the non-copy requirement by R333. URLs do not add specific product features.
2. Assignment ambiguities A01–A03 and A05–A21 are explicit and unresolved; they require clarification but are not silently decided here.
3. Several acceptance criteria necessarily restate qualitative source requirements (professional/meaningful/appropriate); final acceptance requires human review against the assignment wording.
4. All requirements have an ID, acceptance criterion, source line, priority, initial status, and roadmap mapping. S4–S11 verified implementation/deployment-readiness evidence is recorded above; S12 final verification evidence follows.

### S12 final implementation evidence and audit

- Implemented direct pending-seller approval: `PATCH /api/admin/sellers/:sellerId/approve` on the admin router atomically updates an existing `role: "seller", sellerStatus: "pending"` account to `sellerStatus: "approved"` with `updatedAt`, returns the seller, and returns `404`/`409` for missing/non-seller/non-pending accounts. Pending direct sellers remain blocked from listing creation and seller-only APIs until approved; no `sellerApplications` record or schema field was added.
- Implemented application rejection: `PATCH /api/admin/seller-applications/:applicationId/reject` atomically updates a pending `sellerApplications` record with `status: "rejected"`, `reviewedBy`, and `reviewedAt`; it does not modify the applicant's `users` document (`role` remains `user`; unrelated fields unchanged). Invalid/missing IDs return `404`; non-pending applications return `409`; existing resubmission `409` guard is preserved. No notification logic, collection, or schema change was needed because `GET /api/notifications` already derives `application-rejected` (and `application-approved`) items from the specified application record.
- Admin UI: `client/components/admin/admin-sellers.tsx` adds an Approve seller action for pending direct seller accounts and a Reject action for pending upgrade applications, using the shared `ConfirmDialog` for rejection confirmation and existing toast/error handling. Direct-seller rejection and resubmission remain unspecified under A06 and are not invented in the UI.
- Login redirect fix: `client/components/auth/auth-form.tsx` now routes admin logins to `/dashboard/admin` (previously all non-seller roles went to `/dashboard/user`); sellers route to `/dashboard/seller` and users to `/dashboard/user`.
- Integration coverage: `server/tests/seller-governance.integration.test.mjs` now covers both new endpoints (401 unauthenticated, 403 non-admin, 404 invalid/missing, 409 non-pending/repeated decisions), direct pending seller denial before approval and listing creation/cleanup after approval, application rejection preserving the exact user document, rejection notification from `GET /api/notifications` (`application-rejected`, business name, link `/dashboard/user/become-seller`), applicant status endpoint, and preserved resubmission 409.
- Verification after S12 edits: from `server/`, `npm run typecheck`, `npm run lint`, `npm run build`, and `npm run test:auth` passed (12 tests: 12 passed, 0 failed, 0 skipped; the seller-governance test includes the new cases). From `client/`, `npm run typecheck`, `npm run lint`, and `npm run build` passed (all 32 routes generated; only the existing Next.js workspace-root/lockfile advisory warning). Browser verification used temporary local test accounts (cleaned up afterward): approved seller login redirected to `/dashboard/seller`; visiting `/dashboard/user/become-seller` redirected to `/dashboard/seller` (R133); admin login redirected to `/dashboard/admin`; `/dashboard/admin/sellers` rendered pending direct-seller Approve and pending-application Reject controls; confirm dialog rejection removed the pending application and showed the rejection toast; direct-seller approve changed status to approved and removed the Approve action.
- Final status classification follows the user's COMPLETE/PARTIAL/BLOCKED rules. `R002`, `R068`, `R070`, `R133`, `R172`, and `R304` are now COMPLETE. `R006` remains PARTIAL (reviews implemented; trust-score formula/display blocked by A21). `R023` is PARTIAL (business user schema implemented; BetterAuth credential hash lives in adapter-managed `auth_accounts` rather than a `users.password` field; A01 mapping unresolved). Deployment rows `R010`/`R016`/`R018`–`R020` are PARTIAL and `R017`/`R021` BLOCKED pending hosted deployment/live credentials; `R022` BLOCKED (A01); `R148` PARTIAL and `R149` BLOCKED (A08); `R152` PARTIAL (A03); `R168` BLOCKED (A07); `R173` BLOCKED (A09); `R187` BLOCKED (A05/A19); `R207`/`R282` PARTIAL (refund/cancellation absent under A05/A19); `R285` PARTIAL (ban/manage listings complete; suspension A09 and verification A10 blocked); `R255` PARTIAL (custom Tailwind UI instead of a listed UI library); submission items `R267`–`R270` BLOCKED and optional `R271` BLOCKED; optional distinction items `R272`–`R277` PARTIAL (not selected except optional `R119` receipt download, which is COMPLETE); `R015`/R333 qualitative originality review caveat remains as recorded above. All other rows are COMPLETE based on the implementation and test evidence recorded in S4–S12.
- Direct-seller rejection/resubmission (A06) remains an explicit unresolved ambiguity: no direct-seller rejection action, resubmission workflow, or status assignment was invented. No schema fields or collections were added for it.
