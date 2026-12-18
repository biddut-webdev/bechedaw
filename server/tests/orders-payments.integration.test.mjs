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
  ? "Set MONGODB_URI in server/.env to run order/payment integration tests."
  : !configuredSecret || configuredSecret.length < 32
    ? "Set BETTER_AUTH_SECRET in server/.env to run order/payment integration tests."
    : false;

test("orders, verified SSLCommerz payment, and role-scoped transaction workflows", {
  skip: skipReason,
  timeout: 120_000,
}, async () => {
  const databaseName = `bd_s6_${randomBytes(8).toString("hex")}`;
  const connectionString = new ConnectionString(configuredUri);
  connectionString.pathname = `/${databaseName}`;
  const isolatedUri = connectionString.toString();
  const mongo = new MongoClient(isolatedUri);
  let server;
  let closeMongo;
  let database;
  let origin;
  let port;
  let validationMode = "VALID";
  let nextValidationAmount;
  let postedCheckout;
  const gatewayStatuses = new Map();
  const lookupQueries = [];
  let gatewayDelayMs = 0;
  const originalFetch = globalThis.fetch;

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
    process.env.SSLCOMMERZ_STORE_ID = "test-store";
    process.env.SSLCOMMERZ_STORE_PASSWORD = "test-password";
    process.env.SSLCOMMERZ_IS_LIVE = "false";
    process.env.NODE_ENV = "test";

    globalThis.fetch = async (input, init) => {
      const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
      if (url.hostname === "sandbox.sslcommerz.com" && url.pathname === "/gwprocess/v4/api.php") {
        if (gatewayDelayMs) await new Promise((resolve) => setTimeout(resolve, gatewayDelayMs));
        postedCheckout = new URLSearchParams(init.body);
        return Response.json({ status: "SUCCESS", GatewayPageURL: "https://sandbox.sslcommerz.com/gwprocess/test-session" });
      }
      if (url.hostname === "sandbox.sslcommerz.com" && url.pathname === "/validator/api/merchantTransIDvalidationAPI.php") {
        lookupQueries.push(Object.fromEntries(url.searchParams));
        const tranId = url.searchParams.get("tran_id");
        return Response.json({ APIConnect: "DONE", no_of_trans_found: 1, element: [{ tran_id: tranId, status: gatewayStatuses.get(tranId) ?? "PENDING", val_id: `val-${tranId}` }] });
      }
      if (url.hostname === "sandbox.sslcommerz.com" && url.pathname === "/validator/api/validationserverAPI.php") {
        return Response.json({
          status: validationMode,
          val_id: url.searchParams.get("val_id"),
          tran_id: validationMode === "MISMATCH" ? "different-transaction" : url.searchParams.get("val_id")?.replace(/^val-/, ""),
          amount: nextValidationAmount ?? "80.00",
          currency: "BDT",
        });
      }
      return originalFetch(input, init);
    };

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

    const buyer = await register("s6-buyer", "S6 Buyer", "buyer");
    const otherBuyer = await register("s6-other-buyer", "S6 Other Buyer", "buyer");
    const seller = await register("s6-seller", "S6 Seller", "seller");
    const secondSeller = await register("s6-second-seller", "S6 Second Seller", "seller");
    const admin = await register("s6-admin", "S6 Admin", "buyer");
    await database.collection("users").updateMany(
      { _id: { $in: [seller.user._id, secondSeller.user._id] } },
      { $set: { role: "seller", sellerStatus: "approved" } },
    );
    await database.collection("users").updateOne({ _id: admin.user._id }, { $set: { role: "admin" } });

    const categoryId = new ObjectId();
    const listingId = new ObjectId();
    const secondListingId = new ObjectId();
    await database.collection("categories").insertOne({ _id: categoryId, name: "S6 category", description: "", image: "", isActive: true, createdAt: new Date() });
    await database.collection("listings").insertMany([
      { _id: listingId, title: "Verified amount test item", description: "", price: 80, categoryId, condition: "used", location: "Dhaka", images: [], sellerId: seller.user._id, status: "approved", isFeatured: false, views: 0, createdAt: new Date(), updatedAt: new Date() },
      { _id: secondListingId, title: "Second seller item", description: "", price: 35, categoryId, condition: "like-new", location: "Dhaka", images: [], sellerId: secondSeller.user._id, status: "approved", isFeatured: false, views: 0, createdAt: new Date(), updatedAt: new Date() },
    ]);

    const shippingAddress = { name: "S6 Buyer", phone: "+8801000000000", address: "12 Test Road", city: "Dhaka", postalCode: "1200", country: "Bangladesh" };
    const created = await call("/api/orders", {
      method: "POST", token: buyer.token,
      body: { listingId: listingId.toString(), amount: 0.01, paymentStatus: "paid", shippingAddress },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const orderId = created.body.order.id;
    assert.equal(created.body.order.amount, 80, "amount comes from the listing, not the request body");
    assert.equal(created.body.order.status, "pending");
    assert.equal(created.body.order.paymentStatus, "unpaid");
    assert.equal(created.body.order.sellerId, seller.user._id.toString());
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(orderId) })).amount, 80);
    assert.equal((await call(`/api/orders/${orderId}`, { token: otherBuyer.token })).status, 404);
    assert.equal((await call(`/api/orders/${orderId}`, { token: seller.token })).status, 404, "seller cannot read the buyer's private order detail");
    assert.equal((await call("/api/orders", { token: buyer.token })).body.orders.length, 1);
    assert.equal((await call("/api/orders", { token: otherBuyer.token })).body.orders.length, 0);

    const sellerSale = await call("/api/seller/orders", { token: seller.token });
    assert.equal(sellerSale.status, 200);
    assert.equal(sellerSale.body.orders[0].buyer.email, buyer.email);
    assert.equal(sellerSale.body.orders[0].amount, 80);
    assert.equal((await call("/api/seller/orders", { token: buyer.token })).status, 403);

    const sellerPurchase = await call("/api/orders", { method: "POST", token: seller.token, body: { listingId: secondListingId.toString(), shippingAddress } });
    assert.equal(sellerPurchase.status, 201);
    assert.equal((await call("/api/orders", { token: seller.token })).body.orders.length, 1);
    assert.equal((await call("/api/seller/orders", { token: seller.token })).body.orders.length, 1);

    const adminOrders = await call(`/api/admin/orders?q=${encodeURIComponent(buyer.email)}&status=pending&paymentStatus=unpaid`, { token: admin.token });
    assert.equal(adminOrders.status, 200);
    assert.deepEqual(adminOrders.body.orders.map((order) => order.id), [orderId]);
    const adminOrderDetail = await call(`/api/admin/orders/${orderId}`, { token: admin.token });
    assert.equal(adminOrderDetail.status, 200);
    assert.equal(adminOrderDetail.body.order.listing.title, "Verified amount test item");

    const initiated = await call(`/api/payments/orders/${orderId}`, { method: "POST", token: buyer.token });
    assert.equal(initiated.status, 201, JSON.stringify(initiated.body));
    assert.equal(initiated.body.paymentUrl, "https://sandbox.sslcommerz.com/gwprocess/test-session");
    assert.equal(postedCheckout.get("total_amount"), "80");
    assert.equal(postedCheckout.get("currency"), "BDT");
    assert.equal(postedCheckout.get("store_passwd"), "test-password");
    assert.equal(JSON.stringify(initiated.body).includes("test-password"), false);
    assert.equal((await call(`/api/payments/orders/${orderId}`, { method: "POST", token: buyer.token })).status, 409, "pending duplicate checkout is rejected");
    const firstTransaction = initiated.body.payment.transactionId;

    nextValidationAmount = "1.00";
    const invalidAmountCallback = await call("/api/payments/sslcommerz/success", {
      method: "POST", rawBody: new URLSearchParams({ tran_id: firstTransaction, val_id: `val-${firstTransaction}` }).toString(),
      contentType: "application/x-www-form-urlencoded", parseJson: false,
    });
    assert.equal(invalidAmountCallback.status, 303);
    assert.match(invalidAmountCallback.response.headers.get("location"), /payment=verification-failed/);
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(orderId) })).paymentStatus, "unpaid");
    assert.equal((await database.collection("payments").findOne({ transactionId: firstTransaction })).status, "pending");

    gatewayStatuses.set(firstTransaction, "FAILED");
    const failCallback = await call("/api/payments/sslcommerz/fail", {
      method: "POST", rawBody: new URLSearchParams({ tran_id: firstTransaction }).toString(),
      contentType: "application/x-www-form-urlencoded", parseJson: false,
    });
    assert.equal(failCallback.status, 303);
    assert.equal(lookupQueries.at(-1).tran_id, firstTransaction, "fail callback status is verified with the gateway");
    assert.equal(lookupQueries.at(-1).store_passwd, "test-password");
    assert.equal((await database.collection("payments").findOne({ transactionId: firstTransaction })).status, "failed");
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(orderId) })).paymentStatus, "failed");

    nextValidationAmount = undefined;
    validationMode = "INVALID";
    const invalidCallbackPayment = await call(`/api/payments/orders/${orderId}`, { method: "POST", token: buyer.token });
    assert.equal(invalidCallbackPayment.status, 201);
    const secondTransaction = invalidCallbackPayment.body.payment.transactionId;
    const failedValidation = await call("/api/payments/sslcommerz/success", {
      method: "POST", rawBody: new URLSearchParams({ tran_id: secondTransaction, val_id: `val-${secondTransaction}` }).toString(),
      contentType: "application/x-www-form-urlencoded", parseJson: false,
    });
    assert.match(failedValidation.response.headers.get("location"), /payment=verification-failed/);
    assert.equal((await database.collection("payments").findOne({ transactionId: secondTransaction })).status, "pending");
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(orderId) })).paymentStatus, "failed");

    validationMode = "VALID";
    const thirdTransaction = secondTransaction;
    const successCallback = async (transactionId) => call("/api/payments/sslcommerz/success", {
      method: "POST", rawBody: new URLSearchParams({ tran_id: transactionId, val_id: `val-${transactionId}` }).toString(),
      contentType: "application/x-www-form-urlencoded", parseJson: false,
    });
    const verifiedCallback = await successCallback(thirdTransaction);
    assert.equal(verifiedCallback.status, 303);
    assert.match(verifiedCallback.response.headers.get("location"), /payment=success/);
    const paidPayment = await database.collection("payments").findOne({ transactionId: thirdTransaction });
    assert.equal(paidPayment.status, "paid");
    assert.deepEqual(Object.keys(paidPayment).sort(), ["_id", "orderId", "transactionId", "amount", "method", "status", "gatewayResponse", "createdAt"].sort());
    assert.deepEqual(paidPayment.gatewayResponse, { verification: "verified" }, "raw gateway data and credentials are not persisted");
    const paidOrder = await database.collection("orders").findOne({ _id: new ObjectId(orderId) });
    assert.equal(paidOrder.status, "confirmed");
    assert.equal(paidOrder.paymentStatus, "paid");

    const repeatedCallback = await successCallback(thirdTransaction);
    assert.equal(repeatedCallback.status, 303);
    const otherPaidAttemptId = new ObjectId();
    await database.collection("payments").insertOne({
      _id: otherPaidAttemptId, orderId: new ObjectId(orderId), transactionId: `duplicate-${randomBytes(8).toString("hex")}`,
      amount: 80, method: "SSLCommerz", status: "pending", gatewayResponse: {}, createdAt: new Date(),
    });
    const duplicatePaymentCallback = await successCallback((await database.collection("payments").findOne({ _id: otherPaidAttemptId })).transactionId);
    assert.match(duplicatePaymentCallback.response.headers.get("location"), /payment=verification-failed/);
    assert.equal((await database.collection("payments").findOne({ _id: otherPaidAttemptId })).status, "pending");
    await assert.rejects(
      database.collection("payments").insertOne({ _id: new ObjectId(), orderId: new ObjectId(orderId), transactionId: "duplicate-paid-order", amount: 80, method: "SSLCommerz", status: "paid", gatewayResponse: {}, createdAt: new Date() }),
      (error) => error?.code === 11000,
      "database index prevents more than one successful payment for an order",
    );
    assert.equal((await call(`/api/payments/orders/${orderId}`, { method: "POST", token: buyer.token })).status, 409);

    const receipt = await call(`/api/payments/${paidPayment._id}/receipt`, { token: buyer.token, parseJson: false });
    assert.equal(receipt.status, 200);
    assert.match(await receipt.response.text(), new RegExp(thirdTransaction));
    assert.equal((await call(`/api/payments/${paidPayment._id}/receipt`, { token: otherBuyer.token })).status, 404);
    assert.equal((await call(`/api/payments/${paidPayment._id}/receipt`, { token: seller.token })).status, 404);

    const shipped = await call(`/api/orders/${orderId}/shipped`, { method: "PATCH", token: seller.token });
    assert.equal(shipped.status, 200);
    assert.equal(shipped.body.order.status, "shipped");
    assert.equal((await call("/api/reviews", { method: "POST", token: buyer.token, body: { orderId, rating: 5, comment: "Too early" } })).status, 409, "only delivered orders can be reviewed");
    assert.equal((await call(`/api/orders/${orderId}/delivered`, { method: "PATCH", token: seller.token })).status, 409);
    const delivered = await call(`/api/orders/${orderId}/delivered`, { method: "PATCH", token: buyer.token });
    assert.equal(delivered.status, 200);
    assert.equal(delivered.body.order.status, "delivered");

    const replayAfterDelivery = await successCallback(thirdTransaction);
    assert.equal(replayAfterDelivery.status, 303);
    assert.match(replayAfterDelivery.response.headers.get("location"), /payment=success/, "paid replay after delivery reports success");
    const orderAfterReplay = await database.collection("orders").findOne({ _id: new ObjectId(orderId) });
    assert.equal(orderAfterReplay.status, "delivered", "paid replay preserves the delivered order status");
    assert.equal(orderAfterReplay.paymentStatus, "paid");

    for (const body of [
      { orderId, rating: 0, comment: "x" },
      { orderId, rating: 6, comment: "x" },
      { orderId, rating: 4.5, comment: "x" },
      { orderId, rating: "5", comment: "x" },
      { orderId, rating: 5, comment: "   " },
      { orderId: "not-an-id", rating: 5, comment: "x" },
    ]) {
      assert.equal((await call("/api/reviews", { method: "POST", token: buyer.token, body })).status, 400, JSON.stringify(body));
    }
    assert.equal((await call("/api/reviews", { method: "POST", token: admin.token, body: { orderId, rating: 5, comment: "Admin cannot review" } })).status, 403);
    assert.equal((await call("/api/reviews", { method: "POST", token: otherBuyer.token, body: { orderId, rating: 5, comment: "Not my order" } })).status, 404);
    assert.equal((await call("/api/reviews", { method: "POST", token: seller.token, body: { orderId, rating: 5, comment: "Seller is not the buyer" } })).status, 404);
    const createdReview = await call("/api/reviews", { method: "POST", token: buyer.token, body: { orderId, rating: 5, comment: "  Great condition, fast delivery.  " } });
    assert.equal(createdReview.status, 201, JSON.stringify(createdReview.body));
    assert.equal(createdReview.body.review.rating, 5);
    assert.equal(createdReview.body.review.comment, "Great condition, fast delivery.");
    const storedReview = await database.collection("reviews").findOne({ orderId: new ObjectId(orderId) });
    assert.deepEqual(Object.keys(storedReview).sort(), ["_id", "orderId", "reviewerId", "sellerId", "listingId", "rating", "comment", "createdAt"].sort());
    assert.equal(storedReview.reviewerId.toString(), buyer.user._id.toString());
    assert.equal(storedReview.sellerId.toString(), seller.user._id.toString());
    assert.equal(storedReview.listingId.toString(), listingId.toString());
    const duplicateReview = await call("/api/reviews", { method: "POST", token: buyer.token, body: { orderId, rating: 4, comment: "Second review" } });
    assert.equal(duplicateReview.status, 409);
    assert.match(duplicateReview.body.error, /already been reviewed/);
    await assert.rejects(
      database.collection("reviews").insertOne({ _id: new ObjectId(), orderId: new ObjectId(orderId), reviewerId: buyer.user._id, sellerId: seller.user._id, listingId, rating: 3, comment: "dup", createdAt: new Date() }),
      (error) => error?.code === 11000,
      "database index prevents more than one review per order",
    );
    const buyerOrderDetail = await call(`/api/orders/${orderId}`, { token: buyer.token });
    assert.equal(buyerOrderDetail.body.order.review.rating, 5);
    assert.equal(buyerOrderDetail.body.order.review.comment, "Great condition, fast delivery.");
    const mine = await call("/api/reviews/mine", { token: buyer.token });
    assert.equal(mine.status, 200);
    assert.equal(mine.body.reviews.length, 1);
    assert.equal(mine.body.reviews[0].listingTitle, "Verified amount test item");
    assert.equal(mine.body.reviews[0].sellerName, "S6 Seller");
    assert.equal((await call("/api/reviews/mine", { token: otherBuyer.token })).body.reviews.length, 0);
    assert.equal((await call("/api/reviews/mine", { token: admin.token })).status, 403);
    const adminReviews = await call("/api/admin/reviews", { token: admin.token });
    assert.equal(adminReviews.status, 200);
    assert.equal(adminReviews.body.reviews.length, 1);
    assert.equal(adminReviews.body.reviews[0].reviewer.email, buyer.email);
    assert.equal(adminReviews.body.reviews[0].seller.email, seller.email);
    assert.equal(adminReviews.body.reviews[0].listingTitle, "Verified amount test item");
    assert.equal((await call("/api/admin/reviews", { token: buyer.token })).status, 403);
    assert.equal((await call(`/api/admin/reviews/${storedReview._id}`, { method: "DELETE", token: buyer.token })).status, 403);
    const removedReview = await call(`/api/admin/reviews/${storedReview._id}`, { method: "DELETE", token: admin.token });
    assert.equal(removedReview.status, 200);
    assert.equal(await database.collection("reviews").countDocuments({ orderId: new ObjectId(orderId) }), 0);
    assert.equal((await call(`/api/admin/reviews/${new ObjectId()}`, { method: "DELETE", token: admin.token })).status, 404);
    assert.equal((await call("/api/admin/reviews", { token: admin.token })).body.reviews.length, 0);
    assert.equal((await call("/api/reviews/mine", { token: buyer.token })).body.reviews.length, 0);

    const transactions = await call("/api/admin/transactions", { token: admin.token });
    assert.equal(transactions.status, 200);
    assert.equal(transactions.body.transactions.find((row) => row.transactionId === thirdTransaction).buyer.email, buyer.email);
    assert.equal(transactions.body.transactions.find((row) => row.transactionId === thirdTransaction).seller.email, seller.email);
    assert.equal(transactions.body.verifiedGrossRevenue, 80);
    assert.equal(transactions.body.currency, "BDT");
    assert.equal((await call("/api/admin/transactions", { token: buyer.token })).status, 403);
    assert.equal((await call("/api/payments", { token: buyer.token })).body.payments.some((payment) => payment.orderId === orderId), true);
    assert.equal((await call("/api/payments", { token: otherBuyer.token })).body.payments.length, 0);
    assert.equal((await call("/api/payments", { token: seller.token })).body.payments.length >= 1, true);

    const concurrentOrder = await call("/api/orders", { method: "POST", token: buyer.token, body: { listingId: secondListingId.toString(), shippingAddress } });
    assert.equal(concurrentOrder.status, 201, JSON.stringify(concurrentOrder.body));
    const concurrentOrderId = concurrentOrder.body.order.id;
    gatewayDelayMs = 150;
    const concurrentAttempts = await Promise.all([
      call(`/api/payments/orders/${concurrentOrderId}`, { method: "POST", token: buyer.token }),
      call(`/api/payments/orders/${concurrentOrderId}`, { method: "POST", token: buyer.token }),
    ]);
    gatewayDelayMs = 0;
    assert.deepEqual(concurrentAttempts.map((attempt) => attempt.status).sort((a, b) => a - b), [201, 409], "only one concurrent pending payment initiation succeeds");
    const concurrentPending = await database.collection("payments").find({ orderId: new ObjectId(concurrentOrderId), status: "pending" }).toArray();
    assert.equal(concurrentPending.length, 1);
    await assert.rejects(
      database.collection("payments").insertOne({ _id: new ObjectId(), orderId: new ObjectId(concurrentOrderId), transactionId: `pending-${randomBytes(8).toString("hex")}`, amount: 35, method: "SSLCommerz", status: "pending", gatewayResponse: {}, createdAt: new Date() }),
      (error) => error?.code === 11000,
      "database index prevents more than one pending payment attempt for an order",
    );
    const pendingTransaction = concurrentPending[0].transactionId;
    for (const outcome of ["fail", "cancel"]) {
      const unverified = await call(`/api/payments/sslcommerz/${outcome}`, {
        method: "POST", rawBody: new URLSearchParams({ tran_id: pendingTransaction }).toString(),
        contentType: "application/x-www-form-urlencoded", parseJson: false,
      });
      assert.equal(unverified.status, 303);
      assert.match(unverified.response.headers.get("location"), /payment=verification-pending/);
    }
    assert.equal((await database.collection("payments").findOne({ transactionId: pendingTransaction })).status, "pending", "unverified fail/cancel callbacks do not change payment state");
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(concurrentOrderId) })).paymentStatus, "unpaid");
    gatewayStatuses.set(pendingTransaction, "CANCELLED");
    const verifiedCancel = await call("/api/payments/sslcommerz/cancel", {
      method: "POST", rawBody: new URLSearchParams({ tran_id: pendingTransaction }).toString(),
      contentType: "application/x-www-form-urlencoded", parseJson: false,
    });
    assert.equal(verifiedCancel.status, 303);
    assert.match(verifiedCancel.response.headers.get("location"), /payment=cancel/);
    assert.equal((await database.collection("payments").findOne({ transactionId: pendingTransaction })).status, "failed");
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(concurrentOrderId) })).paymentStatus, "failed");
    nextValidationAmount = "35.00";
    const retryInit = await call(`/api/payments/orders/${concurrentOrderId}`, { method: "POST", token: buyer.token });
    assert.equal(retryInit.status, 201, JSON.stringify(retryInit.body));
    const retryTransaction = retryInit.body.payment.transactionId;
    gatewayStatuses.set(retryTransaction, "VALID");
    const forgedFailForValidPayment = await call("/api/payments/sslcommerz/fail", {
      method: "POST", rawBody: new URLSearchParams({ tran_id: retryTransaction }).toString(),
      contentType: "application/x-www-form-urlencoded", parseJson: false,
    });
    nextValidationAmount = undefined;
    assert.equal(forgedFailForValidPayment.status, 303);
    assert.match(forgedFailForValidPayment.response.headers.get("location"), /payment=success/, "gateway-confirmed valid payment is not downgraded by fail callback");
    assert.equal((await database.collection("payments").findOne({ transactionId: retryTransaction })).status, "paid");
    const retryOrder = await database.collection("orders").findOne({ _id: new ObjectId(concurrentOrderId) });
    assert.equal(retryOrder.status, "confirmed");
    assert.equal(retryOrder.paymentStatus, "paid");

    const cancelledOrder = await call("/api/orders", { method: "POST", token: buyer.token, body: { listingId: listingId.toString(), shippingAddress } });
    assert.equal(cancelledOrder.status, 201);
    await database.collection("orders").updateOne({ _id: new ObjectId(cancelledOrder.body.order.id) }, { $set: { status: "cancelled" } });
    assert.equal((await call(`/api/payments/orders/${cancelledOrder.body.order.id}`, { method: "POST", token: buyer.token })).status, 409);
    assert.equal((await call(`/api/admin/orders?status=delivered&paymentStatus=paid&from=2020-01-01`, { token: admin.token })).body.orders.some((order) => order.id === orderId), true);
  } finally {
    globalThis.fetch = originalFetch;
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
      body: { name, email, password: "OrdersPaymentsTest123", image: "https://example.test/avatar.png", accountType },
    });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const tokenResult = await call("/api/auth/token", { jar });
    assert.equal(tokenResult.status, 200);
    const user = await database.collection("users").findOne({ email });
    assert.ok(user);
    return { email, user, token: tokenResult.body.token };
  }

  async function call(path, { method = "GET", token, jar, body, rawBody, contentType, parseJson = true } = {}) {
    const response = await globalThis.fetch(`${origin}/${path.replace(/^\//, "")}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(jar?.header() ? { cookie: jar.header() } : {}),
        ...(contentType ? { "content-type": contentType } : body ? { "content-type": "application/json" } : {}),
      },
      ...(rawBody !== undefined ? { body: rawBody } : body !== undefined ? { body: JSON.stringify(body) } : {}),
      redirect: "manual",
    });
    jar?.absorb(response.headers.getSetCookie?.() ?? []);
    return { status: response.status, body: parseJson ? await response.json().catch(() => null) : null, response };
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
