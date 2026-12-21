import "dotenv/config";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { MongoClient, ObjectId } from "mongodb";
import { ConnectionString } from "mongodb-connection-string-url";
import test from "node:test";

const configuredUri = process.env.MONGODB_URI;
const configuredSecret = process.env.BETTER_AUTH_SECRET;
const skipReason = !configuredUri
  ? "Set MONGODB_URI in server/.env to run dashboard analytics integration tests."
  : !configuredSecret || configuredSecret.length < 32
    ? "Set BETTER_AUTH_SECRET in server/.env to run dashboard analytics integration tests."
    : false;

test("dashboard analytics aggregations, date ranges, roles, and data isolation", {
  skip: skipReason,
  timeout: 120_000,
}, async () => {
  const databaseName = `bd_s8_${randomBytes(8).toString("hex")}`;
  const connectionString = new ConnectionString(configuredUri);
  connectionString.pathname = `/${databaseName}`;
  const isolatedUri = connectionString.toString();
  const mongo = new MongoClient(isolatedUri);
  let server;
  let closeMongo;
  let database;
  let origin;
  let port;

  try {
    await mongo.connect();
    database = mongo.db(databaseName);
    const probe = createServer();
    await new Promise((resolve, reject) => {
      probe.once("error", reject);
      probe.listen(0, "127.0.0.1", resolve);
    });
    const address = probe.address();
    assert.ok(address && typeof address !== "string");
    port = address.port;
    await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));

    process.env.MONGODB_URI = isolatedUri;
    process.env.BETTER_AUTH_URL = `http://127.0.0.1:${port}`;
    process.env.CLIENT_ORIGIN = "http://127.0.0.1:3000";
    process.env.API_PUBLIC_URL = `http://127.0.0.1:${port}`;
    process.env.NODE_ENV = "test";

    const [{ app }, mongodbConfig] = await Promise.all([
      import("../dist/app.js"),
      import("../dist/config/mongodb.js"),
    ]);
    closeMongo = mongodbConfig.closeMongo;
    await mongodbConfig.connectMongo();

    server = app.listen(port, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    origin = `http://127.0.0.1:${port}`;

    const buyer = await register("s8-buyer", "S8 Buyer", "buyer");
    const otherBuyer = await register("s8-other-buyer", "S8 Other Buyer", "buyer");
    const seller1 = await register("s8-seller-one", "S8 Seller One", "seller");
    const seller2 = await register("s8-seller-two", "S8 Seller Two", "seller");
    const pendingSeller = await register("s8-seller-pending", "S8 Seller Pending", "seller");
    const admin = await register("s8-admin", "S8 Admin", "buyer");

    await database.collection("users").updateMany(
      { _id: { $in: [seller1.user._id, seller2.user._id] } },
      { $set: { role: "seller", sellerStatus: "approved" } },
    );
    await database.collection("users").updateOne({ _id: admin.user._id }, { $set: { role: "admin" } });

    const categoryA = new ObjectId();
    const categoryB = new ObjectId();
    const categoryC = new ObjectId();
    await database.collection("categories").insertMany([
      { _id: categoryA, name: "S8 Electronics", description: "", image: "", isActive: true, createdAt: new Date("2026-01-01T00:00:00Z") },
      { _id: categoryB, name: "S8 Books", description: "", image: "", isActive: true, createdAt: new Date("2026-01-01T00:00:00Z") },
      { _id: categoryC, name: "S8 Empty", description: "", image: "", isActive: true, createdAt: new Date("2026-01-01T00:00:00Z") },
    ]);

    const listingIds = {
      s1Approved: new ObjectId(),
      s1Active: new ObjectId(),
      s1Pending: new ObjectId(),
      s1Sold: new ObjectId(),
      s1Rejected: new ObjectId(),
      s2Approved: new ObjectId(),
      s2Pending: new ObjectId(),
      s2Sold: new ObjectId(),
    };
    const listing = (id, sellerId, title, price, categoryId, status, createdAt) => ({
      _id: id, title, description: "", images: [], price, categoryId, condition: "used", location: "Dhaka",
      sellerId, status, isFeatured: false, views: 0, createdAt: new Date(createdAt), updatedAt: new Date(createdAt),
    });
    await database.collection("listings").insertMany([
      listing(listingIds.s1Approved, seller1.user._id, "S1 Approved", 100, categoryA, "approved", "2026-01-05T10:00:00Z"),
      listing(listingIds.s1Active, seller1.user._id, "S1 Active", 60, categoryA, "active", "2026-01-10T10:00:00Z"),
      listing(listingIds.s1Pending, seller1.user._id, "S1 Pending", 200, categoryB, "pending", "2026-02-02T10:00:00Z"),
      listing(listingIds.s1Sold, seller1.user._id, "S1 Sold", 150, categoryB, "sold", "2026-01-15T10:00:00Z"),
      listing(listingIds.s1Rejected, seller1.user._id, "S1 Rejected", 75, categoryB, "rejected", "2026-02-03T10:00:00Z"),
      listing(listingIds.s2Approved, seller2.user._id, "S2 Approved", 35, categoryA, "approved", "2026-02-10T10:00:00Z"),
      listing(listingIds.s2Pending, seller2.user._id, "S2 Pending", 25, categoryB, "pending", "2026-02-11T10:00:00Z"),
      listing(listingIds.s2Sold, seller2.user._id, "S2 Sold", 40, categoryC, "sold", "2026-01-20T10:00:00Z"),
    ]);
    await database.collection("users").updateOne(
      { _id: buyer.user._id },
      { $set: { wishlist: [listingIds.s1Approved, listingIds.s1Active] } },
    );

    const shippingAddress = { name: "S8 Buyer", phone: "+8801000000000", address: "12 Test Road", city: "Dhaka", postalCode: "1200", country: "Bangladesh" };
    const orderSpecs = [
      { key: "o1", buyer: buyer, seller: seller1, listing: "s1Approved", amount: 100, status: "delivered", paymentStatus: "paid", createdAt: "2026-01-15T08:00:00Z", payment: { status: "paid", amount: 100, createdAt: "2026-01-15T08:05:00Z" } },
      { key: "o2", buyer: buyer, seller: seller1, listing: "s1Active", amount: 60, status: "confirmed", paymentStatus: "paid", createdAt: "2026-02-05T08:00:00Z", payment: { status: "paid", amount: 60, createdAt: "2026-02-05T08:05:00Z" } },
      { key: "o3", buyer: buyer, seller: seller1, listing: "s1Pending", amount: 200, status: "pending", paymentStatus: "unpaid", createdAt: "2026-03-01T08:00:00Z", payment: { status: "failed", amount: 200, createdAt: "2026-03-01T08:05:00Z" } },
      { key: "o4", buyer: buyer, seller: seller1, listing: "s1Sold", amount: 150, status: "delivered", paymentStatus: "paid", createdAt: "2025-12-28T08:00:00Z", payment: { status: "paid", amount: 150, createdAt: "2025-12-28T08:05:00Z" } },
      { key: "o5", buyer: buyer, seller: seller1, listing: "s1Approved", amount: 100, status: "cancelled", paymentStatus: "refunded", createdAt: "2026-02-20T08:00:00Z", payment: { status: "refunded", amount: 100, createdAt: "2026-02-20T08:05:00Z" } },
      { key: "o6", buyer: buyer, seller: seller1, listing: "s1Pending", amount: 45, status: "shipped", paymentStatus: "paid", createdAt: "2026-03-10T08:00:00Z", payment: { status: "paid", amount: 45, createdAt: "2026-03-10T08:05:00Z" } },
      { key: "o7", buyer: otherBuyer, seller: seller2, listing: "s2Approved", amount: 35, status: "delivered", paymentStatus: "paid", createdAt: "2026-02-15T08:00:00Z", payment: { status: "paid", amount: 35, createdAt: "2026-02-15T08:05:00Z" } },
      { key: "o8", buyer: otherBuyer, seller: seller2, listing: "s2Sold", amount: 40, status: "shipped", paymentStatus: "paid", createdAt: "2026-01-25T08:00:00Z", payment: { status: "paid", amount: 40, createdAt: "2026-01-25T08:05:00Z" } },
    ];
    const orderIds = {};
    const orders = [];
    const payments = [];
    for (const spec of orderSpecs) {
      const orderId = new ObjectId();
      orderIds[spec.key] = orderId;
      orders.push({
        _id: orderId, buyerId: spec.buyer.user._id, sellerId: spec.seller.user._id,
        listingId: listingIds[spec.listing], amount: spec.amount, status: spec.status,
        paymentStatus: spec.paymentStatus, shippingAddress, createdAt: new Date(spec.createdAt), updatedAt: new Date(spec.createdAt),
      });
      payments.push({
        _id: new ObjectId(), orderId, transactionId: `s8-txn-${spec.key}-${randomBytes(3).toString("hex")}`,
        amount: spec.payment.amount, method: "stripe", status: spec.payment.status,
        gatewayResponse: {}, createdAt: new Date(spec.payment.createdAt),
      });
    }
    await database.collection("orders").insertMany(orders);
    await database.collection("payments").insertMany(payments);
    await database.collection("reviews").insertMany([
      { _id: new ObjectId(), orderId: orderIds.o1, reviewerId: buyer.user._id, sellerId: seller1.user._id, listingId: listingIds.s1Approved, rating: 5, comment: "January review", createdAt: new Date("2026-01-20T08:00:00Z") },
      { _id: new ObjectId(), orderId: orderIds.o4, reviewerId: buyer.user._id, sellerId: seller1.user._id, listingId: listingIds.s1Sold, rating: 4, comment: "February review", createdAt: new Date("2026-02-01T08:00:00Z") },
      { _id: new ObjectId(), orderId: orderIds.o7, reviewerId: otherBuyer.user._id, sellerId: seller2.user._id, listingId: listingIds.s2Approved, rating: 3, comment: "Other buyer review", createdAt: new Date("2026-02-16T08:00:00Z") },
    ]);
    await database.collection("sellerApplications").insertMany([
      { _id: new ObjectId(), userId: seller1.user._id, businessName: "S8 Seller One", businessDescription: "Shop", nidOrDocument: "doc", status: "approved", reviewedBy: admin.user._id, reviewedAt: new Date("2026-01-20T09:00:00Z"), createdAt: new Date("2026-01-15T09:00:00Z") },
      { _id: new ObjectId(), userId: new ObjectId(), businessName: "S8 Rejected", businessDescription: "Shop", nidOrDocument: "doc", status: "rejected", reviewedBy: admin.user._id, reviewedAt: new Date("2026-02-01T09:00:00Z"), createdAt: new Date("2026-01-25T09:00:00Z") },
      { _id: new ObjectId(), userId: pendingSeller.user._id, businessName: "S8 Seller Pending", businessDescription: "Shop", nidOrDocument: "doc", status: "pending", reviewedBy: null, reviewedAt: null, createdAt: new Date("2026-02-10T09:00:00Z") },
    ]);

    // Buyer dashboard: own totals, wishlist count, recent orders/reviews, and isolation.
    assert.equal((await call("/api/dashboard/user")).status, 401);
    const buyerDashboard = await call("/api/dashboard/user", { token: buyer.token });
    assert.equal(buyerDashboard.status, 200, JSON.stringify(buyerDashboard.body));
    assert.deepEqual(buyerDashboard.body.stats, { totalOrders: 6, totalSpent: 355, wishlistCount: 1 }, "only publicly available approved saved listings are counted");
    assert.equal(buyerDashboard.body.recentOrders.length, 5);
    assert.equal(buyerDashboard.body.recentOrders[0].listingTitle, "S1 Pending");
    assert.equal(buyerDashboard.body.recentOrders[0].amount, 45);
    assert.equal(buyerDashboard.body.recentOrders.some((order) => order.id === orderIds.o4.toString()), false, "recent orders are limited to 5 newest");
    assert.equal(buyerDashboard.body.recentReviews.length, 2);
    assert.equal(buyerDashboard.body.recentReviews[0].comment, "February review");
    assert.equal(buyerDashboard.body.recentReviews[0].listingTitle, "S1 Sold");
    assert.equal(buyerDashboard.body.recentReviews[0].sellerName, "S8 Seller One");
    assert.equal(buyerDashboard.body.recentReviews[1].comment, "January review");
    const otherBuyerDashboard = await call("/api/dashboard/user", { token: otherBuyer.token });
    assert.equal(otherBuyerDashboard.status, 200);
    assert.deepEqual(otherBuyerDashboard.body.stats, { totalOrders: 2, totalSpent: 75, wishlistCount: 0 });
    assert.equal(otherBuyerDashboard.body.recentReviews.length, 1);
    assert.equal(otherBuyerDashboard.body.recentReviews[0].comment, "Other buyer review");
    assert.equal((await call("/api/dashboard/user", { token: seller1.token })).body.stats.totalOrders, 0, "seller buyer-overview stays scoped to the seller's own purchases");
    assert.equal((await call("/api/dashboard/user", { token: admin.token })).status, 403);
    assert.equal((await call("/api/dashboard/user", { token: buyer.token, query: "userId=" + otherBuyer.user._id })).body.stats.totalOrders, 6, "buyer query parameters cannot change data scope");

    // Seller dashboard: own listings, orders, revenue, pending shipments, recent orders, trends.
    const sellerDashboard = await call("/api/dashboard/seller", { token: seller1.token });
    assert.equal(sellerDashboard.status, 200, JSON.stringify(sellerDashboard.body));
    assert.deepEqual(sellerDashboard.body.stats.listings, { total: 5, active: 2, approved: 1, pending: 1, sold: 1, rejected: 1 });
    assert.equal(sellerDashboard.body.stats.totalOrders, 6);
    assert.equal(sellerDashboard.body.stats.totalRevenue, 355);
    assert.equal(sellerDashboard.body.stats.pendingShipments, 1);
    assert.equal(sellerDashboard.body.recentOrders.length, 5);
    assert.equal(sellerDashboard.body.recentOrders[0].id, orderIds.o6.toString());
    assert.equal(sellerDashboard.body.recentOrders[0].buyerEmail, buyer.email);
    assert.equal(sellerDashboard.body.recentOrders[4].id, orderIds.o1.toString());
    assert.deepEqual(sellerDashboard.body.monthlyRevenue, [
      { month: "2025-12", revenue: 150 },
      { month: "2026-01", revenue: 100 },
      { month: "2026-02", revenue: 60 },
      { month: "2026-03", revenue: 45 },
    ]);
    const sellerIsolation = await call(`/api/dashboard/seller?sellerId=${seller2.user._id}`, { token: seller1.token });
    assert.equal(sellerIsolation.status, 200);
    assert.equal(sellerIsolation.body.stats.totalRevenue, 355, "sellerId query parameters cannot change data scope");
    const seller2Dashboard = await call("/api/dashboard/seller", { token: seller2.token });
    assert.equal(seller2Dashboard.status, 200);
    assert.deepEqual(seller2Dashboard.body.stats.listings, { total: 3, active: 1, approved: 1, pending: 1, sold: 1, rejected: 0 });
    assert.equal(seller2Dashboard.body.stats.totalOrders, 2);
    assert.equal(seller2Dashboard.body.stats.totalRevenue, 75);
    assert.equal(seller2Dashboard.body.stats.pendingShipments, 0);
    assert.equal((await call("/api/dashboard/seller", { token: buyer.token })).status, 403);
    assert.equal((await call("/api/dashboard/seller", { token: pendingSeller.token })).status, 403);
    assert.equal((await call("/api/dashboard/seller", { token: admin.token })).status, 403);
    assert.equal((await call("/api/dashboard/seller")).status, 401);

    // Admin dashboard: platform-wide aggregation, status distribution, categories, trends, applications, per-seller stats.
    const adminDashboard = await call("/api/dashboard/admin", { token: admin.token });
    assert.equal(adminDashboard.status, 200, JSON.stringify(adminDashboard.body));
    assert.equal(adminDashboard.body.stats.totalUsers, 2);
    assert.deepEqual(adminDashboard.body.stats.sellers, { total: 3, pending: 1, approved: 2, rejected: 0 });
    assert.deepEqual(adminDashboard.body.stats.listings, { total: 8, active: 3, approved: 2, pending: 2, sold: 2, rejected: 1 });
    assert.equal(adminDashboard.body.stats.totalOrders, 8);
    assert.equal(adminDashboard.body.stats.totalRevenue, 430);
    assert.equal(adminDashboard.body.currency, "BDT");
    assert.deepEqual(adminDashboard.body.listingStatusDistribution, [
      { status: "active", count: 1 },
      { status: "approved", count: 2 },
      { status: "pending", count: 2 },
      { status: "rejected", count: 1 },
      { status: "sold", count: 2 },
    ]);
    assert.deepEqual(adminDashboard.body.monthlyListings, [
      { month: "2026-01", listings: 4 },
      { month: "2026-02", listings: 4 },
    ]);
    assert.deepEqual(adminDashboard.body.monthlyOrders, [
      { month: "2025-12", orders: 1 },
      { month: "2026-01", orders: 2 },
      { month: "2026-02", orders: 3 },
      { month: "2026-03", orders: 2 },
    ]);
    assert.deepEqual(adminDashboard.body.monthlyRevenue, [
      { month: "2025-12", revenue: 150 },
      { month: "2026-01", revenue: 140 },
      { month: "2026-02", revenue: 95 },
      { month: "2026-03", revenue: 45 },
    ]);
    assert.deepEqual(adminDashboard.body.popularCategories.map((row) => [row.name, row.listingCount]), [
      ["S8 Books", 4],
      ["S8 Electronics", 3],
      ["S8 Empty", 1],
    ]);
    assert.deepEqual(
      {
        total: adminDashboard.body.sellerApplications.total,
        pending: adminDashboard.body.sellerApplications.pending,
        approved: adminDashboard.body.sellerApplications.approved,
        rejected: adminDashboard.body.sellerApplications.rejected,
      },
      { total: 3, pending: 1, approved: 1, rejected: 1 },
    );
    assert.deepEqual(adminDashboard.body.sellerApplications.monthly, [
      { month: "2026-01", total: 2, pending: 0, approved: 1, rejected: 1 },
      { month: "2026-02", total: 1, pending: 1, approved: 0, rejected: 0 },
    ]);
    assert.deepEqual(adminDashboard.body.sellerApplications.approvals, [
      { month: "2026-01", approved: 1, rejected: 0 },
      { month: "2026-02", approved: 0, rejected: 1 },
    ]);
    assert.deepEqual(
      adminDashboard.body.sellerPerformance.map((row) => [row.email, row.listings, row.orders, row.revenue]),
      [
        [seller1.email, 5, 6, 355],
        [seller2.email, 3, 2, 75],
        [pendingSeller.email, 0, 0, 0],
      ],
    );

    // Date ranges: February 2026 only, invalid/empty ranges rejected.
    const adminFebruary = await call("/api/dashboard/admin?from=2026-02-01&to=2026-02-28", { token: admin.token });
    assert.equal(adminFebruary.status, 200, JSON.stringify(adminFebruary.body));
    assert.equal(adminFebruary.body.stats.totalOrders, 3);
    assert.equal(adminFebruary.body.stats.totalRevenue, 95);
    assert.deepEqual(adminFebruary.body.stats.listings, { total: 4, active: 1, approved: 1, pending: 2, sold: 0, rejected: 1 });
    assert.deepEqual(adminFebruary.body.monthlyOrders, [{ month: "2026-02", orders: 3 }]);
    assert.deepEqual(adminFebruary.body.monthlyRevenue, [{ month: "2026-02", revenue: 95 }]);
    assert.deepEqual(adminFebruary.body.monthlyListings, [{ month: "2026-02", listings: 4 }]);
    assert.equal(adminFebruary.body.sellerApplications.pending, 1);
    assert.equal(adminFebruary.body.sellerApplications.total, 1);
    assert.deepEqual(adminFebruary.body.sellerApplications.approvals, [{ month: "2026-02", approved: 0, rejected: 1 }]);
    assert.deepEqual(
      adminFebruary.body.sellerPerformance.map((row) => [row.email, row.listings, row.orders, row.revenue]),
      [
        [seller1.email, 2, 2, 60],
        [seller2.email, 2, 1, 35],
        [pendingSeller.email, 0, 0, 0],
      ],
    );
    assert.equal(adminFebruary.body.stats.sellers.total, 0, "user/seller counts respect the selected createdAt range");
    const sellerFebruary = await call("/api/dashboard/seller?from=2026-02-01&to=2026-02-28", { token: seller1.token });
    assert.equal(sellerFebruary.status, 200);
    assert.deepEqual(sellerFebruary.body.stats.listings, { total: 2, active: 0, approved: 0, pending: 1, sold: 0, rejected: 1 });
    assert.equal(sellerFebruary.body.stats.totalOrders, 2);
    assert.equal(sellerFebruary.body.stats.totalRevenue, 60);
    assert.equal(sellerFebruary.body.stats.pendingShipments, 1);
    assert.deepEqual(sellerFebruary.body.monthlyRevenue, [{ month: "2026-02", revenue: 60 }]);
    assert.equal(sellerFebruary.body.recentOrders.length, 2);
    assert.equal((await call("/api/dashboard/seller?from=not-a-date", { token: seller1.token })).status, 400);
    assert.equal((await call("/api/dashboard/seller?from=2026-03-01&to=2026-02-01", { token: seller1.token })).status, 400);
    assert.equal((await call("/api/dashboard/admin?to=not-a-date", { token: admin.token })).status, 400);
    assert.equal((await call("/api/dashboard/admin?from=2026-03-01&to=2026-02-01", { token: admin.token })).status, 400);

    // Buyer/seller profile display data and seller-only profile updates (R134/R155/R156).
    await database.collection("users").updateOne(
      { _id: buyer.user._id },
      { $set: { phone: "+8801711111111", address: "House 1, Road 2, Dhaka" } },
    );
    await database.collection("users").updateOne(
      { _id: seller1.user._id },
      { $set: { businessName: "Original Business", businessDescription: "Original description", phone: "+8801800000000", address: "Old seller address" } },
    );
    const buyerMe = await call("/api/users/me", { token: buyer.token });
    assert.equal(buyerMe.status, 200);
    assert.equal(buyerMe.body.user.name, "S8 Buyer");
    assert.equal(buyerMe.body.user.email, buyer.email);
    assert.equal(buyerMe.body.user.phone, "+8801711111111");
    assert.equal(buyerMe.body.user.address, "House 1, Road 2, Dhaka");
    assert.equal(buyerMe.body.user.role, "user");
    const sellerMeBefore = await call("/api/users/me", { token: seller1.token });
    assert.equal(sellerMeBefore.status, 200);
    assert.equal(sellerMeBefore.body.user.businessName, "Original Business");
    assert.equal(sellerMeBefore.body.user.businessDescription, "Original description");
    assert.equal(sellerMeBefore.body.user.phone, "+8801800000000");
    assert.equal(sellerMeBefore.body.user.address, "Old seller address");
    assert.equal(sellerMeBefore.body.user.role, "seller");
    assert.equal(sellerMeBefore.body.user.sellerStatus, "approved");
    assert.equal((await call("/api/users/me/seller-profile", { method: "PATCH" })).status, 401);
    assert.equal((await call("/api/users/me/seller-profile", { method: "PATCH", token: buyer.token, body: { businessName: "Nope" } })).status, 403);
    assert.equal((await call("/api/users/me/seller-profile", { method: "PATCH", token: pendingSeller.token, body: { businessName: "Nope" } })).status, 403);
    assert.equal((await call("/api/users/me/seller-profile", { method: "PATCH", token: admin.token, body: { businessName: "Nope" } })).status, 403);
    for (const body of [
      {},
      { businessName: "   " },
      { businessName: "x".repeat(121) },
      { businessDescription: "" },
      { profileImage: "not-a-url" },
      { phone: "x".repeat(51) },
      { address: "x".repeat(501) },
    ]) {
      assert.equal((await call("/api/users/me/seller-profile", { method: "PATCH", token: seller1.token, body })).status, 400, JSON.stringify(body));
    }
    const updatedSellerProfile = await call("/api/users/me/seller-profile", {
      method: "PATCH",
      token: seller1.token,
      body: {
        businessName: "  Updated Business  ",
        businessDescription: "  Updated description  ",
        phone: "  +8801999999999  ",
        address: "  New seller address, Dhaka  ",
        profileImage: " https://example.test/updated-seller.png ",
        userId: seller2.user._id.toString(),
      },
    });
    assert.equal(updatedSellerProfile.status, 200, JSON.stringify(updatedSellerProfile.body));
    assert.equal(updatedSellerProfile.body.user.businessName, "Updated Business");
    assert.equal(updatedSellerProfile.body.user.businessDescription, "Updated description");
    assert.equal(updatedSellerProfile.body.user.phone, "+8801999999999");
    assert.equal(updatedSellerProfile.body.user.address, "New seller address, Dhaka");
    assert.equal(updatedSellerProfile.body.user.profileImage, "https://example.test/updated-seller.png");
    const storedSeller1 = await database.collection("users").findOne({ _id: seller1.user._id });
    assert.equal(storedSeller1.businessName, "Updated Business");
    assert.equal(storedSeller1.businessDescription, "Updated description");
    assert.equal(storedSeller1.phone, "+8801999999999");
    assert.equal(storedSeller1.address, "New seller address, Dhaka");
    assert.equal(storedSeller1.profileImage, "https://example.test/updated-seller.png");
    assert.deepEqual(Object.keys(storedSeller1).filter((key) => ["businessName", "businessDescription", "phone", "address", "profileImage", "updatedAt"].includes(key)).sort(), ["address", "businessDescription", "businessName", "phone", "profileImage", "updatedAt"]);
    const storedSeller2 = await database.collection("users").findOne({ _id: seller2.user._id });
    assert.equal(storedSeller2.businessName, undefined, "seller profile update stays scoped to the authenticated seller");
    const sellerMeAfter = await call("/api/users/me", { token: seller1.token });
    assert.equal(sellerMeAfter.body.user.businessName, "Updated Business");
    assert.equal(sellerMeAfter.body.user.profileImage, "https://example.test/updated-seller.png");
    assert.equal((await call("/api/users/me", { token: seller1.token })).body.user.businessDescription, "Updated description");

    // Role boundaries for admin analytics endpoint.
    assert.equal((await call("/api/dashboard/admin")).status, 401);
    assert.equal((await call("/api/dashboard/admin", { token: buyer.token })).status, 403);
    assert.equal((await call("/api/dashboard/admin", { token: seller1.token })).status, 403);
    assert.equal((await call("/api/dashboard/admin", { token: pendingSeller.token })).status, 403);

    // Existing admin revenue monitor remains available and consistent with the dashboard's verified gross revenue.
    const transactions = await call("/api/admin/transactions", { token: admin.token });
    assert.equal(transactions.status, 200);
    assert.equal(transactions.body.verifiedGrossRevenue, 430);
    assert.equal(transactions.body.verifiedGrossRevenue, adminDashboard.body.stats.totalRevenue);
    assert.equal(transactions.body.currency, "BDT");
  } finally {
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
      body: { name, email, password: "DashboardAnalyticsTest123", image: "https://example.test/avatar.png", accountType },
    });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const tokenResult = await call("/api/auth/token", { jar });
    assert.equal(tokenResult.status, 200);
    const user = await database.collection("users").findOne({ email });
    assert.ok(user);
    return { email, user, token: tokenResult.body.token };
  }

  async function call(path, { method = "GET", token, jar, body, query } = {}) {
    const separator = path.includes("?") ? "&" : "?";
    const url = `${origin}/${path.replace(/^\//, "")}${query ? `${separator}${query}` : ""}`;
    const response = await fetch(url, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(jar?.header() ? { cookie: jar.header() } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      redirect: "manual",
    });
    jar?.absorb(response.headers.getSetCookie?.() ?? []);
    return { status: response.status, body: await response.json().catch(() => null) };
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
      const name = pair.slice(0, separator).trim(); const value = pair.slice(separator + 1).trim();
      if (attributes.some((attribute) => /^\s*max-age=0\s*$/i.test(attribute))) this.#cookies.delete(name);
      else this.#cookies.set(name, value);
    }
  }
}
