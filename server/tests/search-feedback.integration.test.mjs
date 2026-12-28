import "dotenv/config";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { MongoClient, ObjectId } from "mongodb";
import { ConnectionString } from "mongodb-connection-string-url";
import test from "node:test";
import { createMockCloudinary } from "./cloudinary-mock.mjs";

const configuredUri = process.env.MONGODB_URI;
const configuredSecret = process.env.BETTER_AUTH_SECRET;
const skipReason = !configuredUri
  ? "Set MONGODB_URI in server/.env to run S10 search/validation/feedback integration tests."
  : !configuredSecret || configuredSecret.length < 32
    ? "Set BETTER_AUTH_SECRET in server/.env to run S10 search/validation/feedback integration tests."
    : false;

test("S10 backend search, validation, profile update, and notification workflows", {
  skip: skipReason,
  timeout: 120_000,
}, async () => {
  const databaseName = `bd_s10_${randomBytes(8).toString("hex")}`;
  const connectionString = new ConnectionString(configuredUri);
  connectionString.pathname = `/${databaseName}`;
  const isolatedUri = connectionString.toString();
  const cloudinary = createMockCloudinary();
  const mongo = new MongoClient(isolatedUri);
  let server;
  let closeMongo;
  let origin;

  try {
    globalThis.fetch = cloudinary.fetch;
    await mongo.connect();
    const database = mongo.db(databaseName);
    const probe = createServer();
    await new Promise((resolve, reject) => {
      probe.once("error", reject);
      probe.listen(0, "127.0.0.1", resolve);
    });
    const probeAddress = probe.address();
    assert.ok(probeAddress && typeof probeAddress !== "string");
    const port = probeAddress.port;
    await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));

    process.env.MONGODB_URI = isolatedUri;
    process.env.BETTER_AUTH_URL = `http://127.0.0.1:${port}`;
    process.env.CLIENT_ORIGIN = "http://localhost:3000";
    process.env.CLOUDINARY_CLOUD_NAME = cloudinary.cloudName;
    process.env.CLOUDINARY_API_KEY = cloudinary.apiKey;
    process.env.CLOUDINARY_API_SECRET = cloudinary.apiSecret;
    delete process.env.CLOUDINARY_URL;
    process.env.NODE_ENV = "test";

    const [{ app }, mongodbConfig] = await Promise.all([
      import("../dist/app.js"),
      import("../dist/config/mongodb.js"),
    ]);
    closeMongo = mongodbConfig.closeMongo;
    await mongodbConfig.createMongoClient().connect();

    server = app.listen(port, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    origin = `http://127.0.0.1:${port}`;

    const buyer = await register("s10-buyer", "S10 Buyer", "buyer");
    const otherBuyer = await register("s10-other-buyer", "S10 Other Buyer", "buyer");
    const seller = await register("s10-seller", "S10 Seller", "seller");
    const admin = await register("s10-admin", "S10 Admin", "buyer");
    await database.collection("users").updateOne(
      { _id: seller.user._id },
      { $set: { role: "seller", sellerStatus: "approved" } },
    );
    await database.collection("users").updateOne(
      { _id: admin.user._id },
      { $set: { role: "admin" } },
    );

    const activeCategoryId = new ObjectId();
    const secondaryCategoryId = new ObjectId();
    const inactiveCategoryId = new ObjectId();
    await database.collection("categories").insertMany([
      { _id: activeCategoryId, name: "S10 Electronics", description: "Active fixture", image: "https://example.test/electronics.png", isActive: true, createdAt: new Date() },
      { _id: secondaryCategoryId, name: "S10 Books", description: "Secondary fixture", image: "https://example.test/books.png", isActive: true, createdAt: new Date() },
      { _id: inactiveCategoryId, name: "S10 Hidden", description: "Inactive fixture", image: "https://example.test/hidden.png", isActive: false, createdAt: new Date() },
    ]);

    const day = (value) => new Date(Date.UTC(2026, 0, value));
    const listingFixtures = [
      { key: "alpha", title: "Alpha Camera", description: "Mirrorless body with lens", price: 800, categoryId: activeCategoryId, condition: "used", location: "Dhaka", views: 5, createdAt: day(1) },
      { key: "beta", title: "Beta Laptop", description: "Lightweight notebook", price: 500, categoryId: activeCategoryId, condition: "like-new", location: "Dhaka", views: 50, createdAt: day(2) },
      { key: "gamma", title: "Gamma Tripod", description: "Stable support for alpha camera gear", price: 100, categoryId: activeCategoryId, condition: "new", location: "Chattogram", views: 2, createdAt: day(3) },
      { key: "delta", title: "Delta Novel", description: "Classic fiction", price: 20, categoryId: secondaryCategoryId, condition: "used", location: "Dhaka", views: 100, createdAt: day(4) },
      { key: "epsilon", title: "Epsilon Textbook", description: "Computer science reference", price: 40, categoryId: secondaryCategoryId, condition: "new", location: "Sylhet", views: 10, createdAt: day(5) },
      { key: "zeta", title: "Zeta Lamp", description: "Adjustable desk light", price: 60, categoryId: activeCategoryId, condition: "refurbished", location: "Dhaka", views: 20, createdAt: day(6) },
      { key: "eta", title: "Eta Camera Bag", description: "Padded carry bag", price: 30, categoryId: activeCategoryId, condition: "used", location: "Dhaka", views: 3, createdAt: day(7) },
      { key: "theta", title: "Theta Chair", description: "Wooden dining chair", price: 120, categoryId: activeCategoryId, condition: "used", location: "Khulna", views: 1, createdAt: day(8) },
    ];
    const listingIds = {};
    for (const fixture of listingFixtures) {
      const id = new ObjectId();
      listingIds[fixture.key] = id;
      await database.collection("listings").insertOne({
        _id: id,
        title: fixture.title,
        description: fixture.description,
        price: fixture.price,
        categoryId: fixture.categoryId,
        condition: fixture.condition,
        location: fixture.location,
        images: [],
        sellerId: seller.user._id,
        status: "approved",
        isFeatured: false,
        views: fixture.views,
        createdAt: fixture.createdAt,
        updatedAt: fixture.createdAt,
      });
    }
    const hiddenListingId = new ObjectId();
    const pendingListingId = new ObjectId();
    await database.collection("listings").insertMany([
      { _id: hiddenListingId, title: "Iota Hidden Camera", description: "Inactive category listing", price: 10, categoryId: inactiveCategoryId, condition: "used", location: "Dhaka", images: [], sellerId: seller.user._id, status: "approved", isFeatured: false, views: 999, createdAt: day(9), updatedAt: day(9) },
      { _id: pendingListingId, title: "Kappa Pending Camera", description: "Pending moderation listing", price: 15, categoryId: activeCategoryId, condition: "used", location: "Dhaka", images: [], sellerId: seller.user._id, status: "pending", isFeatured: false, views: 999, createdAt: day(10), updatedAt: day(10) },
    ]);

    const ids = (body) => body.listings.map((listing) => listing.id);

    // R228: search matches title and description, case-insensitively, and never exposes hidden/pending rows.
    const search = await call("/api/listings?q=CAMERA&sort=views");
    assert.equal(search.status, 200, JSON.stringify(search.body));
    assert.deepEqual(ids(search.body), [listingIds.alpha.toString(), listingIds.eta.toString(), listingIds.gamma.toString()]);
    assert.equal(search.body.pagination.total, 3);
    assert.equal(search.body.pagination.totalPages, 1);

    // R229: active category filtering; invalid and inactive category edge cases.
    const books = await call(`/api/listings?categoryId=${secondaryCategoryId}&sort=price-asc`);
    assert.equal(books.status, 200);
    assert.deepEqual(ids(books.body), [listingIds.delta.toString(), listingIds.epsilon.toString()]);
    const hiddenCategory = await call(`/api/listings?categoryId=${inactiveCategoryId}`);
    assert.equal(hiddenCategory.status, 200);
    assert.deepEqual(ids(hiddenCategory.body), []);
    assert.equal(hiddenCategory.body.pagination.total, 0);
    const invalidCategory = await call("/api/listings?categoryId=not-an-object-id");
    assert.equal(invalidCategory.status, 400);
    assert.match(invalidCategory.body.error, /category/i);

    // R230, R231, R232, R233, R234: price range, condition, location, and all sort modes.
    const priceRange = await call("/api/listings?minPrice=40&maxPrice=100&sort=price-asc");
    assert.equal(priceRange.status, 200, JSON.stringify(priceRange.body));
    assert.deepEqual(ids(priceRange.body), [
      listingIds.epsilon.toString(),
      listingIds.zeta.toString(),
      listingIds.gamma.toString(),
    ]);
    const filtered = await call(`/api/listings?categoryId=${activeCategoryId}&condition=used&location=dhaka&minPrice=30&maxPrice=900&sort=price-desc`);
    assert.equal(filtered.status, 200, JSON.stringify(filtered.body));
    assert.deepEqual(ids(filtered.body), [
      listingIds.alpha.toString(),
      listingIds.eta.toString(),
    ]);
    const newestSearch = await call("/api/listings?q=camera&sort=newest");
    assert.deepEqual(ids(newestSearch.body), [
      listingIds.eta.toString(),
      listingIds.gamma.toString(),
      listingIds.alpha.toString(),
    ]);
    const priceAsc = await call("/api/listings?q=camera&sort=price-asc");
    assert.deepEqual(ids(priceAsc.body), [
      listingIds.eta.toString(),
      listingIds.gamma.toString(),
      listingIds.alpha.toString(),
    ]);
    const priceDesc = await call("/api/listings?q=camera&sort=price-desc");
    assert.deepEqual(ids(priceDesc.body), [
      listingIds.alpha.toString(),
      listingIds.gamma.toString(),
      listingIds.eta.toString(),
    ]);
    const byViews = await call("/api/listings?q=camera&sort=views");
    assert.deepEqual(ids(byViews.body), [
      listingIds.alpha.toString(),
      listingIds.eta.toString(),
      listingIds.gamma.toString(),
    ]);
    const popularity = await call("/api/listings?q=camera&sort=popularity");
    assert.equal(popularity.status, 200);
    assert.deepEqual(ids(popularity.body), ids(byViews.body));

    // R235/R236: backend pagination returns disjoint pages, correct metadata, and a server-side subset.
    const firstPage = await call("/api/listings?q=camera&limit=2&page=1");
    assert.equal(firstPage.status, 200, JSON.stringify(firstPage.body));
    assert.deepEqual(ids(firstPage.body), [listingIds.eta.toString(), listingIds.gamma.toString()]);
    assert.deepEqual(firstPage.body.pagination, {
      page: 1, limit: 2, total: 3, totalPages: 2, hasNextPage: true, hasPreviousPage: false,
    });
    const secondPage = await call("/api/listings?q=camera&limit=2&page=2");
    assert.equal(secondPage.status, 200);
    assert.deepEqual(ids(secondPage.body), [listingIds.alpha.toString()]);
    assert.deepEqual(secondPage.body.pagination, {
      page: 2, limit: 2, total: 3, totalPages: 2, hasNextPage: false, hasPreviousPage: true,
    });
    const beyond = await call("/api/listings?q=camera&limit=2&page=3");
    assert.equal(beyond.status, 200);
    assert.deepEqual(ids(beyond.body), []);
    assert.equal(beyond.body.pagination.total, 3);
    assert.equal(beyond.body.pagination.totalPages, 2);
    const fullSecondPage = await call("/api/listings?limit=2&page=2&sort=price-asc");
    assert.equal(fullSecondPage.status, 200);
    assert.equal(fullSecondPage.body.listings.length, 2);
    assert.equal(fullSecondPage.body.pagination.total, 8);
    assert.equal(fullSecondPage.body.pagination.totalPages, 4);
    assert.equal(fullSecondPage.body.pagination.hasPreviousPage, true);
    assert.equal(fullSecondPage.body.pagination.hasNextPage, true);
    assert.equal(JSON.stringify(fullSecondPage.body).includes(hiddenListingId.toString()), false);
    assert.equal(JSON.stringify(fullSecondPage.body).includes(pendingListingId.toString()), false);

    for (const [query, pattern] of [
      ["page=0", /page/i],
      ["page=abc", /page/i],
      ["limit=0", /limit/i],
      ["limit=49", /limit/i],
      ["sort=cheapest", /sort/i],
      ["condition=broken", /condition/i],
      ["minPrice=-1", /minimum price/i],
      ["maxPrice=abc", /maximum price/i],
      ["minPrice=100&maxPrice=10", /minimum price/i],
    ]) {
      const invalid = await call(`/api/listings?${query}`);
      assert.equal(invalid.status, 400, `${query} should be rejected`);
      assert.match(invalid.body.error, pattern);
    }

    // R234: public listing detail increments views only for an approved listing in an active category.
    const rejectedViewListingId = new ObjectId();
    const soldViewListingId = new ObjectId();
    await database.collection("listings").insertMany([
      { _id: rejectedViewListingId, title: "Rejected View Camera", description: "Rejected fixture", price: 10, categoryId: activeCategoryId, condition: "used", location: "Dhaka", images: [], sellerId: seller.user._id, status: "rejected", isFeatured: false, views: 40, createdAt: day(11), updatedAt: day(11) },
      { _id: soldViewListingId, title: "Sold View Camera", description: "Sold fixture", price: 10, categoryId: activeCategoryId, condition: "used", location: "Dhaka", images: [], sellerId: seller.user._id, status: "sold", isFeatured: false, views: 41, createdAt: day(12), updatedAt: day(12) },
    ]);
    const alphaInitialViews = (await database.collection("listings").findOne({ _id: listingIds.alpha })).views;
    const alphaDetail = await call(`/api/listings/${listingIds.alpha}`);
    assert.equal(alphaDetail.status, 200, JSON.stringify(alphaDetail.body));
    assert.equal(alphaDetail.body.listing.views, alphaInitialViews + 1);
    const alphaDetailAgain = await call(`/api/listings/${listingIds.alpha}`);
    assert.equal(alphaDetailAgain.status, 200, JSON.stringify(alphaDetailAgain.body));
    assert.equal(alphaDetailAgain.body.listing.views, alphaInitialViews + 2);
    assert.equal((await database.collection("listings").findOne({ _id: listingIds.alpha })).views, alphaInitialViews + 2);
    const alphaInSearch = await call("/api/listings?q=Alpha%20Camera");
    assert.equal(alphaInSearch.body.listings.find((listing) => listing.id === listingIds.alpha.toString()).views, alphaInitialViews + 2);
    for (const [label, id, initialViews] of [
      ["inactive-category approved listing", hiddenListingId, 999],
      ["pending listing", pendingListingId, 999],
      ["rejected listing", rejectedViewListingId, 40],
      ["sold listing", soldViewListingId, 41],
    ]) {
      const response = await call(`/api/listings/${id}`);
      assert.equal(response.status, 404, `${label} detail should remain hidden`);
      assert.equal((await database.collection("listings").findOne({ _id: id })).views, initialViews, `${label} views must not increment`);
    }
    const missingDetail = await call(`/api/listings/${new ObjectId()}`);
    assert.equal(missingDetail.status, 404);
    const invalidDetail = await call("/api/listings/not-an-object-id");
    assert.equal(invalidDetail.status, 404);

    // R298-R300: listing creation validates price, category, images, and required fields server-side.
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
    const validListingBody = (title) => ({
      title,
      description: "A validated S10 listing fixture",
      categoryId: activeCategoryId.toString(),
      condition: "used",
      price: 75,
      location: "Dhaka",
      images: [{ contentType: "image/png", contentBase64: png.toString("base64") }],
    });
    for (const [label, body, pattern] of [
      ["negative price", { ...validListingBody("Bad price"), price: -1 }, /price/i],
      ["non-numeric price", { ...validListingBody("String price"), price: "75" }, /price/i],
      ["missing category", { ...validListingBody("Missing category"), categoryId: "" }, /category/i],
      ["non-existent category", { ...validListingBody("Unknown category"), categoryId: new ObjectId().toString() }, /category/i],
      ["inactive category", { ...validListingBody("Inactive category"), categoryId: inactiveCategoryId.toString() }, /active category/i],
      ["missing title", { ...validListingBody("   ") }, /title/i],
      ["invalid condition", { ...validListingBody("Bad condition"), condition: "broken" }, /condition/i],
      ["missing images", { ...validListingBody("No images"), images: [] }, /image/i],
      ["invalid image type", { ...validListingBody("Bad image"), images: [{ contentType: "text/plain", contentBase64: png.toString("base64") }] }, /image/i],
    ]) {
      const response = await call("/api/listings", { method: "POST", token: seller.token, body });
      assert.equal(response.status, 400, `${label} should return 400, got ${response.status}: ${JSON.stringify(response.body)}`);
      assert.match(response.body.error, pattern, label);
    }

    const approvedListingResponse = await call("/api/listings", {
      method: "POST", token: seller.token, body: validListingBody("S10 Approved Listing"),
    });
    assert.equal(approvedListingResponse.status, 201, JSON.stringify(approvedListingResponse.body));
    const approvedListingId = approvedListingResponse.body.listing.id;
    assert.equal(approvedListingResponse.body.listing.status, "pending");
    assert.equal((await call(`/api/admin/listings/${approvedListingId}/decision`, {
      method: "PATCH", token: admin.token, body: { status: "approved" },
    })).status, 200);
    assert.equal((await call("/api/listings?q=S10%20Approved%20Listing")).body.listings[0].id, approvedListingId);

    const rejectedListingResponse = await call("/api/listings", {
      method: "POST", token: seller.token, body: validListingBody("S10 Rejected Listing"),
    });
    assert.equal(rejectedListingResponse.status, 201);
    const rejectedListingId = rejectedListingResponse.body.listing.id;
    assert.equal((await call(`/api/admin/listings/${rejectedListingId}/decision`, {
      method: "PATCH", token: admin.token, body: { status: "rejected" },
    })).status, 200);
    assert.equal((await call("/api/listings?q=S10%20Rejected%20Listing")).body.listings.length, 0);

    // R296: admin category validation on both create and update.
    for (const body of [
      { description: "", image: "https://example.test/x.png", isActive: true },
      { name: "Missing image", description: "", isActive: true },
      { name: "Missing flag", description: "", image: "https://example.test/x.png" },
      { name: "x".repeat(121), description: "", image: "https://example.test/x.png", isActive: true },
      { name: "Long description", description: "x".repeat(1001), image: "https://example.test/x.png", isActive: true },
    ]) {
      const response = await call("/api/admin/categories", { method: "POST", token: admin.token, body });
      assert.equal(response.status, 400, JSON.stringify(response.body));
    }
    const categoryUpdate = await call(`/api/admin/categories/${activeCategoryId}`, {
      method: "PATCH", token: admin.token,
      body: { name: "S10 Electronics", description: "Active fixture", image: "", isActive: true },
    });
    assert.equal(categoryUpdate.status, 400);

    // R296/R297: PATCH /api/users/me validates ownership, unknown fields, and field constraints.
    assert.equal((await call("/api/users/me", { method: "PATCH", body: { name: "No auth" } })).status, 401);
    const otherBefore = await database.collection("users").findOne({ _id: otherBuyer.user._id });
    for (const body of [
      {},
      { role: "admin" },
      { name: "Valid Name", role: "admin" },
      { name: "   " },
      { name: "x".repeat(101) },
      { name: 42 },
      { profileImage: "javascript:alert(1)" },
      { profileImage: "ftp://example.test/avatar.png" },
      { profileImage: `https://example.test/${"x".repeat(2049)}` },
      { phone: "1".repeat(51) },
      { address: "x".repeat(501) },
    ]) {
      const response = await call("/api/users/me", { method: "PATCH", token: buyer.token, body });
      assert.equal(response.status, 400, `${JSON.stringify(body).slice(0, 60)} should be rejected`);
      assert.ok(response.body.error, "validation error should be meaningful");
    }
    const buyerStillOriginal = await database.collection("users").findOne({ _id: buyer.user._id });
    assert.equal(buyerStillOriginal.role, "user");
    assert.equal(buyerStillOriginal.name, "S10 Buyer");

    const updatedProfile = await call("/api/users/me", {
      method: "PATCH", token: buyer.token,
      body: {
        name: "  S10 Updated Buyer  ",
        profileImage: "https://example.test/updated-avatar.png",
        phone: " +8801000000000 ",
        address: " 12 Test Road, Dhaka ",
      },
    });
    assert.equal(updatedProfile.status, 200, JSON.stringify(updatedProfile.body));
    assert.equal(updatedProfile.body.user.id, buyer.user._id.toString());
    assert.equal(updatedProfile.body.user.name, "S10 Updated Buyer");
    assert.equal(updatedProfile.body.user.profileImage, "https://example.test/updated-avatar.png");
    assert.equal(updatedProfile.body.user.phone, "+8801000000000");
    assert.equal(updatedProfile.body.user.address, "12 Test Road, Dhaka");
    assert.equal(updatedProfile.body.user.role, "user");
    const updatedMe = await call("/api/users/me", { token: buyer.token });
    assert.equal(updatedMe.body.user.name, "S10 Updated Buyer");
    const clearedImage = await call("/api/users/me", {
      method: "PATCH", token: buyer.token, body: { profileImage: "" },
    });
    assert.equal(clearedImage.status, 200);
    assert.equal(clearedImage.body.user.profileImage, "");
    const otherAfter = await database.collection("users").findOne({ _id: otherBuyer.user._id });
    assert.equal(otherAfter.name, otherBefore.name);
    assert.equal(otherAfter.email, otherBefore.email);

    // R303-R306: notifications are derived from real records, authenticated, and role-scoped.
    assert.equal((await call("/api/notifications")).status, 401);
    const now = Date.now();
    const approvedApplicationId = new ObjectId();
    const rejectedApplicationId = new ObjectId();
    await database.collection("sellerApplications").insertMany([
      { _id: approvedApplicationId, userId: buyer.user._id, businessName: "Buyer Approved Shop", businessDescription: "Fixture", nidOrDocument: "fixture.pdf", status: "approved", reviewedBy: admin.user._id, reviewedAt: new Date(now - 3000), createdAt: new Date(now - 9000) },
      { _id: rejectedApplicationId, userId: buyer.user._id, businessName: "Buyer Rejected Shop", businessDescription: "Fixture", nidOrDocument: "fixture.pdf", status: "rejected", reviewedBy: admin.user._id, reviewedAt: new Date(now - 2000), createdAt: new Date(now - 8000) },
    ]);

    const shippingAddress = { name: "S10 Buyer", phone: "+8801000000000", address: "12 Test Road", city: "Dhaka", postalCode: "1200", country: "Bangladesh" };
    const orderResponse = await call("/api/orders", {
      method: "POST", token: buyer.token,
      body: { listingId: approvedListingId, amount: 1, shippingAddress },
    });
    assert.equal(orderResponse.status, 201, JSON.stringify(orderResponse.body));
    const orderId = orderResponse.body.order.id;
    assert.equal(orderResponse.body.order.amount, 75, "order amount comes from the server-side listing price");

    const sellerAfterOrder = await call("/api/notifications", { token: seller.token });
    assert.equal(sellerAfterOrder.status, 200);
    const sellerTypes = sellerAfterOrder.body.notifications.map((item) => item.type);
    assert.equal(sellerTypes.includes("listing-approved"), true);
    assert.equal(sellerTypes.includes("listing-rejected"), true);
    assert.equal(sellerTypes.includes("new-order"), true);
    const newOrderNotice = sellerAfterOrder.body.notifications.find((item) => item.type === "new-order");
    assert.equal(newOrderNotice.id, `new-order:${orderId}`);
    assert.equal(newOrderNotice.link, "/dashboard/seller/sales");
    assert.match(newOrderNotice.message, new RegExp(orderId));
    assert.match(newOrderNotice.message, /S10 Approved Listing/);
    assert.equal(sellerTypes.includes("payment-successful"), false);
    assert.equal(sellerTypes.includes("application-approved"), false);
    assert.equal(sellerTypes.includes("application-rejected"), false);
    assert.equal(sellerAfterOrder.body.notifications.some((item) => item.type === "listing-approved" && item.id.includes(approvedListingId)), true);
    assert.equal(sellerAfterOrder.body.notifications.some((item) => item.type === "listing-rejected" && item.id.includes(rejectedListingId)), true);

    const buyerBeforePayment = await call("/api/notifications", { token: buyer.token });
    assert.equal(buyerBeforePayment.status, 200);
    const buyerBeforeTypes = buyerBeforePayment.body.notifications.map((item) => item.type);
    assert.equal(buyerBeforeTypes.includes("application-approved"), true);
    assert.equal(buyerBeforeTypes.includes("application-rejected"), true);
    assert.equal(buyerBeforeTypes.includes("payment-successful"), false);
    assert.equal(buyerBeforeTypes.includes("new-order"), false);
    assert.equal(buyerBeforeTypes.includes("listing-approved"), false);

    // Simulate the persisted state produced by a verified payment callback, then re-read derived notifications.
    await database.collection("orders").updateOne(
      { _id: new ObjectId(orderId) },
      { $set: { status: "confirmed", paymentStatus: "paid", updatedAt: new Date(now + 1000) } },
    );
    const buyerAfterPayment = await call("/api/notifications", { token: buyer.token });
    assert.equal(buyerAfterPayment.status, 200);
    const paymentNotice = buyerAfterPayment.body.notifications.find((item) => item.type === "payment-successful");
    assert.ok(paymentNotice);
    assert.equal(paymentNotice.id, `payment-successful:${orderId}`);
    assert.equal(paymentNotice.link, `/dashboard/user/orders/${orderId}`);
    assert.match(paymentNotice.message, /75\.00 BDT/);
    assert.match(paymentNotice.message, /S10 Approved Listing/);
    assert.equal(buyerAfterPayment.body.notifications.some((item) => item.type === "new-order"), false);

    const otherNotifications = await call("/api/notifications", { token: otherBuyer.token });
    assert.equal(otherNotifications.status, 200);
    assert.deepEqual(otherNotifications.body.notifications, []);
    const adminNotifications = await call("/api/notifications", { token: admin.token });
    assert.equal(adminNotifications.status, 200);
    assert.deepEqual(adminNotifications.body.notifications, []);

    const sellerAfterPayment = await call("/api/notifications", { token: seller.token });
    assert.equal(sellerAfterPayment.body.notifications.some((item) => item.type === "new-order"), true);
    assert.equal(sellerAfterPayment.body.notifications.some((item) => item.type === "payment-successful"), false);
    for (const notifications of [sellerAfterPayment.body.notifications, buyerAfterPayment.body.notifications]) {
      for (let index = 1; index < notifications.length; index += 1) {
        assert.ok(
          Date.parse(notifications[index - 1].createdAt) >= Date.parse(notifications[index].createdAt),
          "notifications must be sorted newest first",
        );
      }
      for (const item of notifications) {
        assert.ok(item.id && item.type && item.title && item.message && item.createdAt && item.link);
        assert.ok(!Number.isNaN(Date.parse(item.createdAt)));
      }
    }
  } finally {
    cloudinary.restore();
    if (server) await new Promise((resolve) => server.close(resolve));
    if (closeMongo) await closeMongo();
    await mongo.db(databaseName).dropDatabase().catch(() => undefined);
    await mongo.close();
  }

  async function register(prefix, name, accountType) {
    const email = `${prefix}-${randomBytes(5).toString("hex")}@example.test`;
    const jar = new CookieJar();
    const result = await call("/api/auth/sign-up/email", {
      method: "POST", jar,
      body: { name, email, password: "SearchFeedbackTest123", image: "https://example.test/avatar.png", accountType },
    });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const tokenResult = await call("/api/auth/token", { jar });
    assert.equal(tokenResult.status, 200);
    const user = await mongo.db(databaseName).collection("users").findOne({ email });
    assert.ok(user);
    return { email, user, token: tokenResult.body.token };
  }

  async function call(path, { method = "GET", token, jar, body } = {}) {
    const response = await fetch(`${origin}/${path.replace(/^\//, "")}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(jar?.header() ? { cookie: jar.header() } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    jar?.absorb(response.headers.getSetCookie?.() ?? []);
    return {
      status: response.status,
      body: await response.json().catch(() => null),
    };
  }
});

class CookieJar {
  #cookies = new Map();

  header() { return [...this.#cookies].map(([name, value]) => `${name}=${value}`).join("; "); }

  absorb(setCookies) {
    for (const cookie of setCookies) {
      const [pair, ...attributes] = cookie.split(";");
      const separator = pair.indexOf("=");
      if (separator < 0) continue;
      const name = pair.slice(0, separator).trim();
      const value = pair.slice(separator + 1).trim();
      if (attributes.some((attribute) => /^\s*max-age=0\s*$/i.test(attribute))) this.#cookies.delete(name);
      else this.#cookies.set(name, value);
    }
  }
}
