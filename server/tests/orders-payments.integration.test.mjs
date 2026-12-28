import "dotenv/config";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createHmac, randomBytes } from "node:crypto";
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

test("orders, verified Stripe payment, and role-scoped transaction workflows", {
  skip: skipReason,
  timeout: 360_000,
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
  const stripeCheckoutRequests = [];
  const stripeRefundRequests = [];
  const stripeRetrieveRequests = [];
  const stripeExpireRequests = [];
  const stripeSessions = new Map();
  let stripeSessionCounter = 0;
  let stripeDelayMs = 0;
  let stripeCreateFailure = false;
  let stripeAmountTooSmall = false;
  let stripeInvalidUrl = false;
  let stripeExpireFailure = false;
  let stripeRefundFailure = false;
  let stripeRefundStatus = "succeeded";
  let stripeRefundCounter = 0;
  const originalFetch = globalThis.fetch;
  const stripeSecretKey = "sk_test_mock_bechedaw";
  const stripeWebhookSecret = "whsec_mock_bechedaw_secret";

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
    process.env.STRIPE_SECRET_KEY = stripeSecretKey;
    process.env.STRIPE_WEBHOOK_SECRET = stripeWebhookSecret;
    process.env.NODE_ENV = "test";

    globalThis.fetch = async (input, init) => {
      const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
      if (url.hostname === "api.stripe.com" && url.pathname === "/v1/checkout/sessions" && init?.method === "POST") {
        if (stripeDelayMs) await new Promise((resolve) => setTimeout(resolve, stripeDelayMs));
        const rawBody = typeof init.body === "string" ? init.body : init.body instanceof URLSearchParams ? init.body.toString() : "";
        const form = new URLSearchParams(rawBody);
        stripeCheckoutRequests.push({ headers: new Headers(init.headers), body: form });
        if (stripeAmountTooSmall) {
          return new Response(JSON.stringify({
            error: {
              type: "invalid_request_error",
              code: "amount_too_small",
              message: "Amount must convert to at least 50 cents.",
            },
          }), { status: 400, headers: { "content-type": "application/json" } });
        }
        if (stripeCreateFailure) {
          return new Response(JSON.stringify({ error: { type: "api_error", message: "Mock Stripe failure" } }), {
            status: 500, headers: { "content-type": "application/json" },
          });
        }
        const id = `cs_test_${++stripeSessionCounter}`;
        const session = {
          id,
          object: "checkout.session",
          url: stripeInvalidUrl ? "https://evil.example/checkout" : `https://checkout.stripe.com/c/pay/${id}`,
          mode: "payment",
          status: "open",
          payment_status: "unpaid",
          amount_total: Number(form.get("line_items[0][price_data][unit_amount]")),
          currency: form.get("line_items[0][price_data][currency]"),
          client_reference_id: form.get("client_reference_id"),
          metadata: {
            orderId: form.get("metadata[orderId]"),
            transactionId: form.get("metadata[transactionId]"),
          },
          payment_intent: `pi_test_${form.get("metadata[transactionId]")}`,
        };
        stripeSessions.set(id, session);
        return Response.json(session);
      }
      if (url.hostname === "api.stripe.com" && url.pathname === "/v1/refunds" && init?.method === "POST") {
        const rawBody = typeof init.body === "string" ? init.body : init.body instanceof URLSearchParams ? init.body.toString() : "";
        const form = new URLSearchParams(rawBody);
        const headers = new Headers(init.headers);
        stripeRefundRequests.push({ headers, body: form });
        if (stripeRefundFailure) {
          return new Response(JSON.stringify({ error: { type: "api_error", message: "Mock Stripe refund failure" } }), {
            status: 500, headers: { "content-type": "application/json" },
          });
        }
        const transactionId = form.get("metadata[transactionId]");
        const payment = await database.collection("payments").findOne({ transactionId });
        if (!payment || form.get("payment_intent") !== payment.gatewayResponse?.paymentIntentId) {
          return new Response(JSON.stringify({ error: { message: "Refund payment intent mismatch" } }), { status: 400, headers: { "content-type": "application/json" } });
        }
        return Response.json({
          id: `re_test_${++stripeRefundCounter}`,
          object: "refund",
          amount: Math.round(payment.amount * 100),
          currency: "bdt",
          payment_intent: form.get("payment_intent"),
          metadata: {
            orderId: form.get("metadata[orderId]"),
            transactionId,
            refundRequestId: form.get("metadata[refundRequestId]"),
          },
          status: stripeRefundStatus,
        });
      }
      const expireMatch = url.hostname === "api.stripe.com" && url.pathname.match(/^\/v1\/checkout\/sessions\/(cs_[^/]+)\/expire$/);
      if (expireMatch && init?.method === "POST") {
        const sessionId = expireMatch[1];
        stripeExpireRequests.push({ sessionId, headers: new Headers(init.headers) });
        if (stripeExpireFailure) {
          return new Response(JSON.stringify({ error: { type: "api_error", message: "Mock expire failure" } }), {
            status: 500, headers: { "content-type": "application/json" },
          });
        }
        const session = stripeSessions.get(sessionId);
        if (!session) return new Response(JSON.stringify({ error: { message: "Not found" } }), { status: 404, headers: { "content-type": "application/json" } });
        session.status = "expired";
        return Response.json(session);
      }
      const retrieveMatch = url.hostname === "api.stripe.com" && url.pathname.match(/^\/v1\/checkout\/sessions\/(cs_[^/]+)$/);
      if (retrieveMatch && (!init?.method || init.method === "GET")) {
        const sessionId = retrieveMatch[1];
        stripeRetrieveRequests.push({ sessionId, headers: new Headers(init.headers) });
        const session = stripeSessions.get(sessionId);
        if (!session) return new Response(JSON.stringify({ error: { message: "Not found" } }), { status: 404, headers: { "content-type": "application/json" } });
        return Response.json(session);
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
    const belowMinListingId = new ObjectId();
    const sixtyBdtListingId = new ObjectId();
    const zeroListingId = new ObjectId();
    const asyncListingId = new ObjectId();
    const cancelListingId = new ObjectId();
    const raceListingId = new ObjectId();
    const reconcileListingId = new ObjectId();
    const cancelPaidListingId = new ObjectId();
    const callbackFailListingId = new ObjectId();
    await database.collection("categories").insertOne({ _id: categoryId, name: "S6 category", description: "", image: "", isActive: true, createdAt: new Date() });
    await database.collection("listings").insertMany([
      { _id: listingId, title: "Verified amount test item", description: "", price: 80, categoryId, condition: "used", location: "Dhaka", images: [], sellerId: seller.user._id, status: "approved", isFeatured: false, views: 0, createdAt: new Date(), updatedAt: new Date() },
      { _id: secondListingId, title: "Second seller item", description: "", price: 70, categoryId, condition: "like-new", location: "Dhaka", images: [], sellerId: secondSeller.user._id, status: "approved", isFeatured: false, views: 0, createdAt: new Date(), updatedAt: new Date() },
      { _id: belowMinListingId, title: "Below minimum BDT item", description: "", price: 35, categoryId, condition: "used", location: "Dhaka", images: [], sellerId: seller.user._id, status: "approved", isFeatured: false, views: 0, createdAt: new Date(), updatedAt: new Date() },
      { _id: sixtyBdtListingId, title: "Stripe USD minimum boundary item", description: "", price: 60, categoryId, condition: "used", location: "Dhaka", images: [], sellerId: seller.user._id, status: "approved", isFeatured: false, views: 0, createdAt: new Date(), updatedAt: new Date() },
      { _id: zeroListingId, title: "Zero price item", description: "", price: 0, categoryId, condition: "used", location: "Dhaka", images: [], sellerId: seller.user._id, status: "approved", isFeatured: false, views: 0, createdAt: new Date(), updatedAt: new Date() },
      { _id: asyncListingId, title: "Async payment item", description: "", price: 80, categoryId, condition: "used", location: "Dhaka", images: [], sellerId: seller.user._id, status: "approved", isFeatured: false, views: 0, createdAt: new Date(), updatedAt: new Date() },
      { _id: cancelListingId, title: "Cancel retry item", description: "", price: 80, categoryId, condition: "used", location: "Dhaka", images: [], sellerId: seller.user._id, status: "approved", isFeatured: false, views: 0, createdAt: new Date(), updatedAt: new Date() },
      { _id: raceListingId, title: "Concurrent race item", description: "", price: 90, categoryId, condition: "used", location: "Dhaka", images: [], sellerId: seller.user._id, status: "approved", isFeatured: false, views: 0, createdAt: new Date(), updatedAt: new Date() },
      { _id: reconcileListingId, title: "Reconcile payment item", description: "", price: 85, categoryId, condition: "used", location: "Dhaka", images: [], sellerId: seller.user._id, status: "approved", isFeatured: false, views: 0, createdAt: new Date(), updatedAt: new Date() },
      { _id: cancelPaidListingId, title: "Already paid on cancel item", description: "", price: 95, categoryId, condition: "used", location: "Dhaka", images: [], sellerId: seller.user._id, status: "approved", isFeatured: false, views: 0, createdAt: new Date(), updatedAt: new Date() },
      { _id: callbackFailListingId, title: "Callback verification item", description: "", price: 70, categoryId, condition: "used", location: "Dhaka", images: [], sellerId: seller.user._id, status: "approved", isFeatured: false, views: 0, createdAt: new Date(), updatedAt: new Date() },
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

    assert.equal((await call(`/api/payments/orders/${orderId}`, { method: "POST" })).status, 401);
    assert.equal((await call(`/api/payments/orders/${orderId}`, { method: "POST", token: otherBuyer.token })).status, 404);
    assert.equal((await call(`/api/payments/orders/${orderId}`, { method: "POST", token: seller.token })).status, 404, "seller cannot pay for a buyer's order");
    assert.equal((await call(`/api/payments/orders/${orderId}`, { method: "POST", token: admin.token })).status, 403);

    const requestCountBeforeLiveKey = stripeCheckoutRequests.length;
    process.env.STRIPE_SECRET_KEY = "sk_live_should_be_rejected";
    const liveKeyAttempt = await call(`/api/payments/orders/${orderId}`, { method: "POST", token: buyer.token });
    process.env.STRIPE_SECRET_KEY = stripeSecretKey;
    assert.equal(liveKeyAttempt.status, 503, "live Stripe keys must be rejected in Test Mode");
    assert.equal(JSON.stringify(liveKeyAttempt.body).includes("sk_live_"), false);
    assert.equal(stripeCheckoutRequests.length, requestCountBeforeLiveKey, "Stripe API must not be called with a live key");
    assert.equal(await database.collection("payments").countDocuments({ orderId: new ObjectId(orderId) }), 0);

    const initiated = await call(`/api/payments/orders/${orderId}`, { method: "POST", token: buyer.token });
    assert.equal(initiated.status, 201, JSON.stringify(initiated.body));
    assert.match(initiated.body.paymentUrl, /^https:\/\/checkout\.stripe\.com\/c\/pay\/cs_test_/);
    assert.equal(initiated.body.payment.method, "Stripe");
    const firstTransaction = initiated.body.payment.transactionId;
    const stripeRequest = stripeCheckoutRequests.at(-1);
    assert.ok(stripeRequest);
    assert.equal(stripeRequest.body.get("mode"), "payment");
    assert.equal(stripeRequest.body.get("line_items[0][price_data][unit_amount]"), "8000");
    assert.equal(stripeRequest.body.get("line_items[0][price_data][currency]"), "bdt");
    assert.equal(stripeRequest.body.get("client_reference_id"), orderId);
    assert.equal(stripeRequest.body.get("metadata[orderId]"), orderId);
    assert.equal(stripeRequest.body.get("metadata[transactionId]"), firstTransaction);
    assert.equal(stripeRequest.body.get("payment_intent_data[metadata][orderId]"), orderId);
    assert.equal(stripeRequest.body.get("payment_intent_data[metadata][transactionId]"), firstTransaction);
    assert.equal(stripeRequest.headers.get("idempotency-key"), `checkout-session-${firstTransaction}`);
    const pendingStoredPayment = await database.collection("payments").findOne({ transactionId: firstTransaction });
    assert.match(pendingStoredPayment.gatewayResponse.sessionId, /^cs_test_/);
    assert.equal(stripeRequest.body.get("success_url"), `${origin}/api/payments/callback?session_id={CHECKOUT_SESSION_ID}`);
    assert.match(stripeRequest.body.get("cancel_url"), new RegExp(`/dashboard/user/orders/${orderId}\\?payment=cancel$`));
    assert.equal(JSON.stringify(initiated.body).includes(stripeSecretKey), false);
    assert.equal(JSON.stringify(initiated.body).includes(stripeWebhookSecret), false);
    assert.equal((await call(`/api/payments/orders/${orderId}`, { method: "POST", token: buyer.token })).status, 409, "pending duplicate checkout is rejected");

    const invalidAmountPayload = checkoutSessionPayload("checkout.session.completed", {
      orderId, transactionId: firstTransaction, amount: 100,
    });
    const invalidAmountWebhook = await postStripeWebhook(invalidAmountPayload);
    assert.equal(invalidAmountWebhook.status, 400);
    assert.equal((await database.collection("payments").findOne({ transactionId: firstTransaction })).status, "pending");
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(orderId) })).paymentStatus, "unpaid");

    const invalidSignatureWebhook = await postStripeWebhook(invalidAmountPayload, {
      signature: stripeSignature(invalidAmountPayload, "whsec_wrong_secret"),
    });
    assert.equal(invalidSignatureWebhook.status, 400);
    const missingSignatureWebhook = await call("/api/payments/webhook", {
      method: "POST", rawBody: invalidAmountPayload, contentType: "application/json", parseJson: true,
    });
    assert.equal(missingSignatureWebhook.status, 400);
    assert.equal((await database.collection("payments").findOne({ transactionId: firstTransaction })).status, "pending");

    const failedWebhook = await postStripeWebhook(checkoutSessionPayload("checkout.session.async_payment_failed", {
      orderId, transactionId: firstTransaction,
    }));
    assert.equal(failedWebhook.status, 200, JSON.stringify(failedWebhook.body));
    const failedPayment = await database.collection("payments").findOne({ transactionId: firstTransaction });
    assert.equal(failedPayment.status, "failed");
    assert.deepEqual(failedPayment.gatewayResponse, { verification: "gateway-failed" });
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(orderId) })).paymentStatus, "failed");

    const cancelledAttempt = await call(`/api/payments/orders/${orderId}`, { method: "POST", token: buyer.token });
    assert.equal(cancelledAttempt.status, 201, JSON.stringify(cancelledAttempt.body));
    const secondTransaction = cancelledAttempt.body.payment.transactionId;
    const mismatchedFailedWebhook = await postStripeWebhook(checkoutSessionPayload("checkout.session.async_payment_failed", {
      orderId, transactionId: secondTransaction, amount: 100,
    }));
    assert.equal(mismatchedFailedWebhook.status, 400);
    assert.equal((await database.collection("payments").findOne({ transactionId: secondTransaction })).status, "pending");
    const mismatchedOrderWebhook = await postStripeWebhook(checkoutSessionPayload("checkout.session.completed", {
      orderId, transactionId: secondTransaction, metadata: { orderId: new ObjectId().toString(), transactionId: secondTransaction },
    }));
    assert.equal(mismatchedOrderWebhook.status, 400);
    assert.equal((await database.collection("payments").findOne({ transactionId: secondTransaction })).status, "pending");

    const expiredWebhook = await postStripeWebhook(checkoutSessionPayload("checkout.session.expired", {
      orderId, transactionId: secondTransaction,
    }));
    assert.equal(expiredWebhook.status, 200, JSON.stringify(expiredWebhook.body));
    assert.equal((await database.collection("payments").findOne({ transactionId: secondTransaction })).status, "failed");
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(orderId) })).paymentStatus, "failed");

    const paidInitiated = await call(`/api/payments/orders/${orderId}`, { method: "POST", token: buyer.token });
    assert.equal(paidInitiated.status, 201, JSON.stringify(paidInitiated.body));
    const thirdTransaction = paidInitiated.body.payment.transactionId;
    const paidPayload = checkoutSessionPayload("checkout.session.completed", { orderId, transactionId: thirdTransaction });
    const verifiedWebhook = await postStripeWebhook(paidPayload);
    assert.equal(verifiedWebhook.status, 200, JSON.stringify(verifiedWebhook.body));
    const paidPayment = await database.collection("payments").findOne({ transactionId: thirdTransaction });
    assert.equal(paidPayment.status, "paid");
    assert.equal(paidPayment.method, "Stripe");
    assert.deepEqual(Object.keys(paidPayment).sort(), ["_id", "orderId", "transactionId", "amount", "method", "status", "gatewayResponse", "createdAt"].sort());
    assert.deepEqual(Object.keys(paidPayment.gatewayResponse).sort(), ["verification", "sessionId", "paymentIntentId"].sort());
    assert.equal(paidPayment.gatewayResponse.verification, "verified");
    assert.match(paidPayment.gatewayResponse.sessionId, /^cs_test_/);
    assert.match(paidPayment.gatewayResponse.paymentIntentId, /^pi_test_/);
    assert.equal(JSON.stringify(paidPayment.gatewayResponse).includes(stripeSecretKey), false, "Stripe credentials are never persisted");
    const paidOrder = await database.collection("orders").findOne({ _id: new ObjectId(orderId) });
    assert.equal(paidOrder.status, "confirmed");
    assert.equal(paidOrder.paymentStatus, "paid");
    const soldListing = await database.collection("listings").findOne({ _id: listingId });
    assert.equal(soldListing.status, "sold", "verified payment transitions the listing to sold");
    assert.equal((await call(`/api/listings/${listingId}`)).status, 404, "sold listing is hidden from public detail");
    assert.equal((await call("/api/listings")).body.listings.some((row) => row.id === listingId.toString()), false, "sold listing is excluded from public browse");
    assert.equal((await call("/api/orders", { method: "POST", token: otherBuyer.token, body: { listingId: listingId.toString(), shippingAddress } })).status, 409, "duplicate order for sold listing is rejected");

    const repeatedWebhook = await postStripeWebhook(paidPayload);
    assert.equal(repeatedWebhook.status, 200);
    assert.equal((await database.collection("payments").findOne({ transactionId: thirdTransaction })).status, "paid");
    const lateFailedWebhook = await postStripeWebhook(checkoutSessionPayload("checkout.session.expired", {
      orderId, transactionId: thirdTransaction,
    }));
    assert.equal(lateFailedWebhook.status, 200);
    assert.equal((await database.collection("payments").findOne({ transactionId: thirdTransaction })).status, "paid", "late failure events do not downgrade a paid payment");
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(orderId) })).paymentStatus, "paid");

    const otherPaidAttemptId = new ObjectId();
    await database.collection("payments").insertOne({
      _id: otherPaidAttemptId, orderId: new ObjectId(orderId), transactionId: `duplicate-${randomBytes(8).toString("hex")}`,
      amount: 80, method: "Stripe", status: "pending", gatewayResponse: {}, createdAt: new Date(),
    });
    const duplicateTransaction = (await database.collection("payments").findOne({ _id: otherPaidAttemptId })).transactionId;
    const duplicatePaymentWebhook = await postStripeWebhook(checkoutSessionPayload("checkout.session.completed", {
      orderId, transactionId: duplicateTransaction,
    }));
    assert.equal(duplicatePaymentWebhook.status, 400);
    assert.equal((await database.collection("payments").findOne({ _id: otherPaidAttemptId })).status, "pending");
    await assert.rejects(
      database.collection("payments").insertOne({ _id: new ObjectId(), orderId: new ObjectId(orderId), transactionId: "duplicate-paid-order", amount: 80, method: "Stripe", status: "paid", gatewayResponse: {}, createdAt: new Date() }),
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

    const replayAfterDelivery = await postStripeWebhook(paidPayload);
    assert.equal(replayAfterDelivery.status, 200, "paid replay after delivery is acknowledged");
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
    const paidCancellation = await call(`/api/orders/${orderId}/cancel`, { method: "POST", token: buyer.token });
    assert.equal(paidCancellation.status, 409, "paid orders cannot be cancelled outside the refund workflow");
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(orderId) })).paymentStatus, "paid");
    assert.deepEqual(Object.keys(storedReview).sort(), ["_id", "orderId", "reviewerId", "sellerId", "listingId", "rating", "comment", "createdAt"].sort());
    assert.equal(storedReview.reviewerId.toString(), buyer.user._id.toString());
    assert.equal(storedReview.sellerId.toString(), seller.user._id.toString());
    assert.equal(storedReview.listingId.toString(), listingId.toString());
    const trustListingId = new ObjectId();
    await database.collection("listings").insertOne({
      _id: trustListingId, title: "Seller trust score fixture", description: "", price: 80,
      categoryId, condition: "used", location: "Dhaka", images: [], sellerId: seller.user._id,
      status: "approved", isFeatured: false, views: 0, createdAt: new Date(), updatedAt: new Date(),
    });
    const trustedListing = await call(`/api/listings/${trustListingId}`);
    assert.equal(trustedListing.status, 200);
    assert.deepEqual(trustedListing.body.listing.sellerTrust, { averageRating: 5, reviewCount: 1 });
    assert.deepEqual(trustedListing.body.listing.reviews, [], "verified reviews are scoped to their own listing");
    const unpaidDeliveredOrderId = new ObjectId();
    await database.collection("orders").insertOne({
      _id: unpaidDeliveredOrderId, buyerId: buyer.user._id, sellerId: seller.user._id, listingId: trustListingId,
      amount: 80, status: "delivered", paymentStatus: "unpaid", shippingAddress, createdAt: new Date(), updatedAt: new Date(),
    });
    const unpaidDeliveredReview = await call("/api/reviews", {
      method: "POST", token: buyer.token,
      body: { orderId: unpaidDeliveredOrderId.toString(), rating: 5, comment: "Unpaid delivered review must fail" },
    });
    assert.equal(unpaidDeliveredReview.status, 409, JSON.stringify(unpaidDeliveredReview.body));
    assert.match(unpaidDeliveredReview.body.error, /paid, delivered/);
    assert.equal(await database.collection("reviews").countDocuments({ orderId: unpaidDeliveredOrderId }), 0, "unpaid delivered orders cannot be reviewed");
    await database.collection("listings").updateOne({ _id: listingId }, { $set: { status: "approved" } });
    const reviewedListing = await call(`/api/listings/${listingId}`);
    assert.equal(reviewedListing.status, 200);
    assert.equal(reviewedListing.body.listing.reviews.length, 1);
    assert.deepEqual(Object.keys(reviewedListing.body.listing.reviews[0]).sort(), ["id", "rating", "comment", "reviewerName", "createdAt"].sort());
    assert.equal(reviewedListing.body.listing.reviews[0].id, storedReview._id.toString());
    assert.equal(reviewedListing.body.listing.reviews[0].rating, 5);
    assert.equal(reviewedListing.body.listing.reviews[0].comment, "Great condition, fast delivery.");
    assert.equal(reviewedListing.body.listing.reviews[0].reviewerName, "S6 Buyer");
    await database.collection("orders").updateOne({ _id: new ObjectId(orderId) }, { $set: { status: "confirmed" } });
    assert.deepEqual((await call(`/api/listings/${trustListingId}`)).body.listing.sellerTrust, { averageRating: null, reviewCount: 0 }, "reviews on undelivered orders do not affect seller trust");
    assert.deepEqual((await call(`/api/listings/${listingId}`)).body.listing.reviews, [], "reviews on undelivered orders are not shown publicly");
    await database.collection("orders").updateOne({ _id: new ObjectId(orderId) }, { $set: { status: "delivered" } });
    assert.equal((await call(`/api/listings/${listingId}`)).body.listing.reviews.length, 1, "delivered verified reviews are shown again");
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
    assert.deepEqual((await call(`/api/listings/${trustListingId}`)).body.listing.sellerTrust, { averageRating: null, reviewCount: 0 }, "unverified reviews do not affect seller trust");
    assert.deepEqual((await call(`/api/listings/${listingId}`)).body.listing.reviews, [], "removed reviews disappear from public listing details");
    await database.collection("listings").updateOne({ _id: listingId }, { $set: { status: "sold" } });

    assert.equal((await call(`/api/payments/orders/${orderId}/refunds`, { method: "POST" })).status, 401);
    assert.equal((await call(`/api/payments/orders/${orderId}/refunds`, { method: "POST", token: otherBuyer.token })).status, 404);
    assert.equal((await call(`/api/payments/orders/${orderId}/refunds`, { method: "POST", token: admin.token })).status, 403);
    const firstRefundRequest = await call(`/api/payments/orders/${orderId}/refunds`, { method: "POST", token: buyer.token });
    assert.equal(firstRefundRequest.status, 201, JSON.stringify(firstRefundRequest.body));
    const firstRefundRequestId = firstRefundRequest.body.refundRequest.id;
    assert.equal((await call(`/api/payments/orders/${orderId}/refunds`, { method: "POST", token: buyer.token })).status, 409);
    assert.equal((await call(`/api/payments/admin/orders/${orderId}/refunds/${firstRefundRequestId}`, { method: "PATCH", body: { decision: "approved" } })).status, 401);
    assert.equal((await call(`/api/payments/admin/orders/${orderId}/refunds/${firstRefundRequestId}`, { method: "PATCH", token: buyer.token, body: { decision: "rejected" } })).status, 403);
    const rejectedRefund = await call(`/api/payments/admin/orders/${orderId}/refunds/${firstRefundRequestId}`, {
      method: "PATCH", token: admin.token, body: { decision: "rejected" },
    });
    assert.equal(rejectedRefund.status, 200, JSON.stringify(rejectedRefund.body));
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(orderId) })).paymentStatus, "paid");
    const nextRefundRequest = await call(`/api/payments/orders/${orderId}/refunds`, { method: "POST", token: buyer.token });
    assert.equal(nextRefundRequest.status, 201, JSON.stringify(nextRefundRequest.body));
    const refundRequestId = nextRefundRequest.body.refundRequest.id;
    assert.equal((await call(`/api/payments/admin/orders/${orderId}/refunds/${refundRequestId}`, {
      method: "PATCH", token: admin.token, body: { decision: "other" },
    })).status, 400);
    stripeRefundFailure = true;
    const failedStripeRefund = await call(`/api/payments/admin/orders/${orderId}/refunds/${refundRequestId}`, {
      method: "PATCH", token: admin.token, body: { decision: "approved" },
    });
    stripeRefundFailure = false;
    assert.equal(failedStripeRefund.status, 502);
    assert.equal((await database.collection("payments").findOne({ transactionId: thirdTransaction })).status, "paid");
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(orderId) })).paymentStatus, "paid");
    stripeRefundStatus = "pending";
    const pendingStripeRefund = await call(`/api/payments/admin/orders/${orderId}/refunds/${refundRequestId}`, {
      method: "PATCH", token: admin.token, body: { decision: "approved" },
    });
    assert.equal(pendingStripeRefund.status, 502, JSON.stringify(pendingStripeRefund.body));
    assert.equal(stripeRefundRequests.at(-1).headers.get("idempotency-key"), `refund-${thirdTransaction}-${refundRequestId}`);
    assert.equal((await database.collection("payments").findOne({ transactionId: thirdTransaction })).status, "paid");
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(orderId) })).paymentStatus, "paid");
    assert.equal((await call(`/api/payments/orders/${orderId}/refunds`, { method: "POST", token: buyer.token })).status, 409, "a refund in processing cannot be duplicated");
    const refundMetadata = {
      orderId, transactionId: thirdTransaction, refundRequestId,
    };
    const refundPayload = (type, refund) => JSON.stringify({
      id: `evt_${randomBytes(8).toString("hex")}`, object: "event", type,
      created: Math.floor(Date.now() / 1000), livemode: false, pending_webhooks: 1,
      request: { id: null, idempotency_key: null }, data: { object: refund },
    });
    const refundIntentId = `pi_test_${thirdTransaction}`;
    const badRefundWebhook = await postStripeWebhook(refundPayload("refund.updated", {
      id: "re_test_invalid", object: "refund", status: "succeeded", amount: 8001, currency: "bdt",
      payment_intent: refundIntentId, metadata: refundMetadata,
    }));
    assert.equal(badRefundWebhook.status, 400);
    const successfulRefund = {
      id: "re_test_confirmed", object: "refund", status: "succeeded", amount: 8000, currency: "bdt",
      payment_intent: refundIntentId, metadata: refundMetadata,
    };
    const successfulRefundWebhook = await postStripeWebhook(refundPayload("refund.updated", successfulRefund));
    assert.equal(successfulRefundWebhook.status, 200, JSON.stringify(successfulRefundWebhook.body));
    assert.equal((await database.collection("payments").findOne({ transactionId: thirdTransaction })).status, "refunded");
    const refundedOrder = await database.collection("orders").findOne({ _id: new ObjectId(orderId) });
    assert.equal(refundedOrder.status, "refunded");
    assert.equal(refundedOrder.paymentStatus, "refunded");
    assert.equal(refundedOrder.refundRequests.find((item) => item.id === refundRequestId).status, "approved");
    assert.equal((await postStripeWebhook(refundPayload("refund.updated", successfulRefund))).status, 200, "refund.updated replay is idempotent");
    const duplicateChargeRefund = await postStripeWebhook(refundPayload("charge.refunded", {
      id: "ch_test_refunded", object: "charge", payment_intent: refundIntentId, refunded: true,
      amount: 8000, amount_refunded: 8000, refunds: { data: [successfulRefund] },
    }));
    assert.equal(duplicateChargeRefund.status, 200, "charge.refunded is accepted after verified full refund");
    assert.equal((await database.collection("payments").findOne({ transactionId: thirdTransaction })).status, "refunded");

    const transactions = await call("/api/admin/transactions", { token: admin.token });
    assert.equal(transactions.status, 200);
    assert.equal(transactions.body.transactions.find((row) => row.transactionId === thirdTransaction).buyer.email, buyer.email);
    assert.equal(transactions.body.transactions.find((row) => row.transactionId === thirdTransaction).seller.email, seller.email);
    assert.equal(transactions.body.verifiedGrossRevenue, 0, "a completed full refund is excluded from paid gross revenue");
    assert.equal(transactions.body.currency, "BDT");
    assert.equal((await call("/api/admin/transactions", { token: buyer.token })).status, 403);
    assert.equal((await call("/api/payments", { token: buyer.token })).body.payments.some((payment) => payment.orderId === orderId), true);
    assert.equal((await call("/api/payments", { token: otherBuyer.token })).body.payments.length, 0);
    assert.equal((await call("/api/payments", { token: seller.token })).body.payments.length >= 1, true);

    // Approved sellers keep full buyer capabilities while retaining seller access.
    const sellerBuyListingId = new ObjectId();
    await database.collection("listings").insertOne({
      _id: sellerBuyListingId, title: "Seller buyer workflow item", description: "Cross-seller purchase fixture",
      price: 75, categoryId, condition: "used", location: "Dhaka", images: [], sellerId: secondSeller.user._id,
      status: "approved", isFeatured: false, views: 0, createdAt: new Date(), updatedAt: new Date(),
    });
    const sellerBrowse = await call("/api/listings?q=Seller%20buyer%20workflow%20item");
    assert.equal(sellerBrowse.status, 200);
    assert.equal(sellerBrowse.body.listings.some((listing) => listing.id === sellerBuyListingId.toString()), true);
    assert.equal((await call(`/api/listings/${sellerBuyListingId}`)).status, 200);
    const sellerWishlistAdd = await call("/api/users/me/wishlist", {
      method: "POST", token: seller.token, body: { listingId: sellerBuyListingId.toString() },
    });
    assert.equal(sellerWishlistAdd.status, 201, JSON.stringify(sellerWishlistAdd.body));
    assert.equal((await call("/api/users/me/wishlist", { token: seller.token })).body.listings.some((listing) => listing.id === sellerBuyListingId.toString()), true);
    assert.equal((await call("/api/dashboard/user", { token: seller.token })).body.stats.wishlistCount, 1);
    assert.equal((await call("/api/orders", {
      method: "POST", token: seller.token, body: { listingId: trustListingId.toString(), shippingAddress },
    })).status, 404, "seller-owners cannot buy their own listings");
    const sellerPurchaseOrder = await call("/api/orders", {
      method: "POST", token: seller.token, body: { listingId: sellerBuyListingId.toString(), shippingAddress },
    });
    assert.equal(sellerPurchaseOrder.status, 201, JSON.stringify(sellerPurchaseOrder.body));
    const sellerOrderId = sellerPurchaseOrder.body.order.id;
    assert.equal(sellerPurchaseOrder.body.order.buyerId, seller.user._id.toString());
    assert.equal(sellerPurchaseOrder.body.order.sellerId, secondSeller.user._id.toString());
    assert.equal(sellerPurchaseOrder.body.order.amount, 75);
    assert.equal((await call(`/api/orders/${sellerOrderId}`, { token: secondSeller.token })).status, 404, "seller cannot read the buyer's order as the seller");
    assert.equal((await call(`/api/orders/${sellerOrderId}`, { token: seller.token })).status, 200);
    assert.equal((await call("/api/orders", { token: seller.token })).body.orders.some((order) => order.id === sellerOrderId), true);
    assert.equal((await call("/api/orders", { token: secondSeller.token })).body.orders.some((order) => order.id === sellerOrderId), false);
    const sellerPayInit = await call(`/api/payments/orders/${sellerOrderId}`, { method: "POST", token: seller.token });
    assert.equal(sellerPayInit.status, 201, JSON.stringify(sellerPayInit.body));
    const sellerPaidWebhook = await postStripeWebhook(checkoutSessionPayload("checkout.session.completed", {
      orderId: sellerOrderId, transactionId: sellerPayInit.body.payment.transactionId, amount: 7500,
    }));
    assert.equal(sellerPaidWebhook.status, 200, JSON.stringify(sellerPaidWebhook.body));
    const sellerOrderPaid = await database.collection("orders").findOne({ _id: new ObjectId(sellerOrderId) });
    assert.equal(sellerOrderPaid.status, "confirmed");
    assert.equal(sellerOrderPaid.paymentStatus, "paid");
    assert.equal((await database.collection("listings").findOne({ _id: sellerBuyListingId })).status, "sold");
    assert.equal((await call(`/api/orders/${sellerOrderId}/shipped`, { method: "PATCH", token: seller.token })).status, 409, "buyer cannot mark another seller's order shipped");
    const sellerOrderShipped = await call(`/api/orders/${sellerOrderId}/shipped`, { method: "PATCH", token: secondSeller.token });
    assert.equal(sellerOrderShipped.status, 200, JSON.stringify(sellerOrderShipped.body));
    assert.equal(sellerOrderShipped.body.order.status, "shipped");
    assert.equal((await call(`/api/orders/${sellerOrderId}/delivered`, { method: "PATCH", token: secondSeller.token })).status, 409, "seller cannot mark the buyer's order delivered");
    const sellerOrderDelivered = await call(`/api/orders/${sellerOrderId}/delivered`, { method: "PATCH", token: seller.token });
    assert.equal(sellerOrderDelivered.status, 200, JSON.stringify(sellerOrderDelivered.body));
    assert.equal(sellerOrderDelivered.body.order.status, "delivered");
    assert.equal((await call("/api/reviews", {
      method: "POST", token: secondSeller.token, body: { orderId: sellerOrderId, rating: 5, comment: "Not the buyer" },
    })).status, 404);
    const sellerReview = await call("/api/reviews", {
      method: "POST", token: seller.token, body: { orderId: sellerOrderId, rating: 5, comment: "  Smooth cross-seller purchase.  " },
    });
    assert.equal(sellerReview.status, 201, JSON.stringify(sellerReview.body));
    assert.equal(sellerReview.body.review.rating, 5);
    assert.equal(sellerReview.body.review.comment, "Smooth cross-seller purchase.");
    assert.equal((await call(`/api/orders/${sellerOrderId}`, { token: seller.token })).body.order.review.comment, "Smooth cross-seller purchase.");
    assert.equal((await call("/api/reviews", {
      method: "POST", token: seller.token, body: { orderId: sellerOrderId, rating: 4, comment: "Duplicate seller review" },
    })).status, 409);
    assert.equal((await call("/api/reviews/mine", { token: seller.token })).body.reviews.some((review) => (
      review.orderId === sellerOrderId && review.listingTitle === "Seller buyer workflow item"
    )), true, "seller purchases appear in My Reviews");
    const secondSellerListing = await call(`/api/listings/${secondListingId}`);
    assert.equal(secondSellerListing.status, 200);
    assert.deepEqual(secondSellerListing.body.listing.sellerTrust, { averageRating: 5, reviewCount: 1 }, "seller reviews contribute to the other seller's trust score");
    assert.equal((await call("/api/listings/seller", { token: seller.token })).status, 200, "seller retains seller capability after buying");
    assert.equal((await call("/api/dashboard/seller", { token: seller.token })).status, 200);
    const sellerBuyerDashboard = await call("/api/dashboard/user", { token: seller.token });
    assert.equal(sellerBuyerDashboard.status, 200);
    assert.equal(sellerBuyerDashboard.body.stats.totalOrders, 2);
    assert.equal(sellerBuyerDashboard.body.stats.totalSpent, 75);
    assert.equal(sellerBuyerDashboard.body.stats.wishlistCount, 0, "sold wishlist listings are excluded from available wishlist counts");

    const concurrentOrder = await call("/api/orders", { method: "POST", token: buyer.token, body: { listingId: secondListingId.toString(), shippingAddress } });
    assert.equal(concurrentOrder.status, 201, JSON.stringify(concurrentOrder.body));
    const concurrentOrderId = concurrentOrder.body.order.id;
    stripeDelayMs = 150;
    const concurrentAttempts = await Promise.all([
      call(`/api/payments/orders/${concurrentOrderId}`, { method: "POST", token: buyer.token }),
      call(`/api/payments/orders/${concurrentOrderId}`, { method: "POST", token: buyer.token }),
    ]);
    stripeDelayMs = 0;
    assert.deepEqual(concurrentAttempts.map((attempt) => attempt.status).sort((a, b) => a - b), [201, 409], "only one concurrent pending payment initiation succeeds");
    const concurrentPending = await database.collection("payments").find({ orderId: new ObjectId(concurrentOrderId), status: "pending" }).toArray();
    assert.equal(concurrentPending.length, 1);
    await assert.rejects(
      database.collection("payments").insertOne({ _id: new ObjectId(), orderId: new ObjectId(concurrentOrderId), transactionId: `pending-${randomBytes(8).toString("hex")}`, amount: 70, method: "Stripe", status: "pending", gatewayResponse: {}, createdAt: new Date() }),
      (error) => error?.code === 11000,
      "database index prevents more than one pending payment attempt for an order",
    );
    const pendingTransaction = concurrentPending[0].transactionId;
    const pendingExpiredPayload = checkoutSessionPayload("checkout.session.expired", {
      orderId: concurrentOrderId, transactionId: pendingTransaction, amount: 7000,
    });
    const invalidSignatureExpired = await postStripeWebhook(pendingExpiredPayload, {
      signature: stripeSignature(pendingExpiredPayload, "whsec_wrong_secret"),
    });
    assert.equal(invalidSignatureExpired.status, 400);
    const mismatchedExpired = await postStripeWebhook(checkoutSessionPayload("checkout.session.expired", {
      orderId: concurrentOrderId, transactionId: pendingTransaction, amount: 100,
    }));
    assert.equal(mismatchedExpired.status, 400);
    const unpaidCompleted = await postStripeWebhook(checkoutSessionPayload("checkout.session.completed", {
      orderId: concurrentOrderId, transactionId: pendingTransaction, amount: 7000, paymentStatus: "unpaid",
    }));
    assert.equal(unpaidCompleted.status, 200);
    assert.equal((await database.collection("payments").findOne({ transactionId: pendingTransaction })).status, "pending", "unverified, mismatched, or unpaid events do not change payment state");
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(concurrentOrderId) })).paymentStatus, "unpaid");
    const verifiedCancel = await postStripeWebhook(pendingExpiredPayload);
    assert.equal(verifiedCancel.status, 200, JSON.stringify(verifiedCancel.body));
    assert.equal((await database.collection("payments").findOne({ transactionId: pendingTransaction })).status, "failed");
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(concurrentOrderId) })).paymentStatus, "failed");
    const retryInit = await call(`/api/payments/orders/${concurrentOrderId}`, { method: "POST", token: buyer.token });
    assert.equal(retryInit.status, 201, JSON.stringify(retryInit.body));
    const retryTransaction = retryInit.body.payment.transactionId;
    const retryPaidPayload = checkoutSessionPayload("checkout.session.completed", {
      orderId: concurrentOrderId, transactionId: retryTransaction, amount: 7000,
    });
    const retryPaidWebhook = await postStripeWebhook(retryPaidPayload);
    assert.equal(retryPaidWebhook.status, 200, JSON.stringify(retryPaidWebhook.body));
    const duplicateRetryWebhook = await postStripeWebhook(retryPaidPayload);
    assert.equal(duplicateRetryWebhook.status, 200, "duplicate webhook delivery is idempotent");
    const lateFailForValidPayment = await postStripeWebhook(checkoutSessionPayload("checkout.session.async_payment_failed", {
      orderId: concurrentOrderId, transactionId: retryTransaction, amount: 7000,
    }));
    assert.equal(lateFailForValidPayment.status, 200);
    assert.equal((await database.collection("payments").findOne({ transactionId: retryTransaction })).status, "paid", "verified paid payment is not downgraded by a late failure webhook");
    const retryOrder = await database.collection("orders").findOne({ _id: new ObjectId(concurrentOrderId) });
    assert.equal(retryOrder.status, "confirmed");
    assert.equal(retryOrder.paymentStatus, "paid");
    assert.equal((await database.collection("listings").findOne({ _id: secondListingId })).status, "sold");

    const belowMinOrder = await call("/api/orders", { method: "POST", token: buyer.token, body: { listingId: belowMinListingId.toString(), shippingAddress } });
    assert.equal(belowMinOrder.status, 201);
    assert.equal(belowMinOrder.body.order.amount, 35, "order amount comes from the listing price");
    const reqCountBeforeMin = stripeCheckoutRequests.length;
    stripeAmountTooSmall = true;
    const belowMinPay = await call(`/api/payments/orders/${belowMinOrder.body.order.id}`, { method: "POST", token: buyer.token });
    stripeAmountTooSmall = false;
    assert.equal(belowMinPay.status, 409, "Stripe amount_too_small is returned as 409");
    assert.match(belowMinPay.body.error, /below Stripe's minimum supported charge amount/);
    assert.equal(stripeCheckoutRequests.length, reqCountBeforeMin + 1, "Stripe is called with the stored positive amount");
    assert.equal(stripeCheckoutRequests.at(-1).body.get("line_items[0][price_data][unit_amount]"), "3500");
    const belowMinPayment = await database.collection("payments").findOne({ orderId: new ObjectId(belowMinOrder.body.order.id) });
    assert.equal(belowMinPayment.status, "failed");
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(belowMinOrder.body.order.id) })).paymentStatus, "failed");
    assert.equal((await call(`/api/orders/${belowMinOrder.body.order.id}/cancel`, { method: "POST" })).status, 401);
    assert.equal((await call(`/api/orders/${belowMinOrder.body.order.id}/cancel`, { method: "POST", token: otherBuyer.token })).status, 404);
    assert.equal((await call(`/api/orders/${belowMinOrder.body.order.id}/cancel`, { method: "POST", token: admin.token })).status, 403);
    const unpaidOrderCancelled = await call(`/api/orders/${belowMinOrder.body.order.id}/cancel`, { method: "POST", token: buyer.token });
    assert.equal(unpaidOrderCancelled.status, 200, JSON.stringify(unpaidOrderCancelled.body));
    assert.equal(unpaidOrderCancelled.body.order.status, "cancelled");
    assert.equal(await database.collection("payments").countDocuments({ orderId: new ObjectId(belowMinOrder.body.order.id) }), 1);
    const sixtyBdtOrder = await call("/api/orders", { method: "POST", token: buyer.token, body: { listingId: sixtyBdtListingId.toString(), shippingAddress } });
    assert.equal(sixtyBdtOrder.status, 201);
    assert.equal(sixtyBdtOrder.body.order.amount, 60);
    const reqCountBeforeSixty = stripeCheckoutRequests.length;
    const sixtyPay = await call(`/api/payments/orders/${sixtyBdtOrder.body.order.id}`, { method: "POST", token: buyer.token });
    assert.equal(sixtyPay.status, 201, JSON.stringify(sixtyPay.body));
    assert.equal(sixtyPay.body.payment.amount, 60, "checkout uses the stored listing price");
    assert.equal(stripeCheckoutRequests.length, reqCountBeforeSixty + 1);
    assert.equal(stripeCheckoutRequests.at(-1).body.get("line_items[0][price_data][unit_amount]"), "6000");
    const sixtyPaymentDoc = await database.collection("payments").findOne({ transactionId: sixtyPay.body.payment.transactionId });
    const sixtySessionId = sixtyPaymentDoc.gatewayResponse.sessionId;
    assert.equal((await call("/api/payments/callback")).status, 400);
    assert.equal((await call("/api/payments/callback?session_id=not-a-session")).status, 400);
    assert.equal((await call("/api/payments/callback?session_id=cs_unknown_session")).status, 502);
    const pendingCallback = await call(`/api/payments/callback?session_id=${sixtySessionId}`);
    assert.equal(pendingCallback.status, 302);
    assert.equal(
      pendingCallback.response.headers.get("location"),
      `${process.env.CLIENT_ORIGIN}/dashboard/user/orders/${sixtyBdtOrder.body.order.id}?payment=verification-pending`,
    );
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(sixtyBdtOrder.body.order.id) })).paymentStatus, "unpaid", "unpaid callback never marks an order paid");
    stripeSessions.get(sixtySessionId).status = "complete";
    stripeSessions.get(sixtySessionId).payment_status = "paid";
    const paidCallback = await call(`/api/payments/callback?session_id=${sixtySessionId}`);
    assert.equal(paidCallback.status, 302);
    assert.equal(
      paidCallback.response.headers.get("location"),
      `${process.env.CLIENT_ORIGIN}/dashboard/user/orders/${sixtyBdtOrder.body.order.id}?payment=success`,
    );
    assert.equal((await database.collection("payments").findOne({ _id: sixtyPaymentDoc._id })).status, "paid");
    const callbackOrder = await database.collection("orders").findOne({ _id: new ObjectId(sixtyBdtOrder.body.order.id) });
    assert.equal(callbackOrder.status, "confirmed");
    assert.equal(callbackOrder.paymentStatus, "paid");
    assert.equal((await database.collection("listings").findOne({ _id: sixtyBdtListingId })).status, "sold");
    const replayPaidCallback = await call(`/api/payments/callback?session_id=${sixtySessionId}`);
    assert.equal(replayPaidCallback.status, 302);
    assert.equal(
      replayPaidCallback.response.headers.get("location"),
      `${process.env.CLIENT_ORIGIN}/dashboard/user/orders/${sixtyBdtOrder.body.order.id}?payment=success`,
      "callback replay is idempotent",
    );
    assert.equal(await database.collection("payments").countDocuments({ orderId: new ObjectId(sixtyBdtOrder.body.order.id), status: "paid" }), 1);
    const zeroOrder = await call("/api/orders", { method: "POST", token: buyer.token, body: { listingId: zeroListingId.toString(), shippingAddress } });
    assert.equal(zeroOrder.status, 201);
    assert.equal((await call(`/api/payments/orders/${zeroOrder.body.order.id}`, { method: "POST", token: buyer.token })).status, 409, "zero-amount order is rejected");
    assert.equal(stripeCheckoutRequests.length, reqCountBeforeSixty + 1);

    const asyncOrder = await call("/api/orders", { method: "POST", token: buyer.token, body: { listingId: asyncListingId.toString(), shippingAddress } });
    assert.equal(asyncOrder.status, 201);
    const asyncOrderId = asyncOrder.body.order.id;
    const asyncInit = await call(`/api/payments/orders/${asyncOrderId}`, { method: "POST", token: buyer.token });
    assert.equal(asyncInit.status, 201, JSON.stringify(asyncInit.body));
    const asyncTransaction = asyncInit.body.payment.transactionId;
    const currencyMismatchWebhook = await postStripeWebhook(checkoutSessionPayload("checkout.session.async_payment_succeeded", {
      orderId: asyncOrderId, transactionId: asyncTransaction, amount: 8000, currency: "usd",
    }));
    assert.equal(currencyMismatchWebhook.status, 400);
    assert.equal((await database.collection("payments").findOne({ transactionId: asyncTransaction })).status, "pending");
    const asyncPaidWebhook = await postStripeWebhook(checkoutSessionPayload("checkout.session.async_payment_succeeded", {
      orderId: asyncOrderId, transactionId: asyncTransaction, amount: 8000,
    }));
    assert.equal(asyncPaidWebhook.status, 200, JSON.stringify(asyncPaidWebhook.body));
    assert.equal((await database.collection("payments").findOne({ transactionId: asyncTransaction })).status, "paid");
    const asyncOrderAfter = await database.collection("orders").findOne({ _id: new ObjectId(asyncOrderId) });
    assert.equal(asyncOrderAfter.status, "confirmed");
    assert.equal(asyncOrderAfter.paymentStatus, "paid");
    assert.equal((await database.collection("listings").findOne({ _id: asyncListingId })).status, "sold");

    const raceOrderA = await call("/api/orders", { method: "POST", token: buyer.token, body: { listingId: raceListingId.toString(), shippingAddress } });
    const raceOrderB = await call("/api/orders", { method: "POST", token: otherBuyer.token, body: { listingId: raceListingId.toString(), shippingAddress } });
    assert.equal(raceOrderA.status, 201);
    assert.equal(raceOrderB.status, 201);
    const racePayA = await call(`/api/payments/orders/${raceOrderA.body.order.id}`, { method: "POST", token: buyer.token });
    const racePayB = await call(`/api/payments/orders/${raceOrderB.body.order.id}`, { method: "POST", token: otherBuyer.token });
    assert.equal(racePayA.status, 201);
    assert.equal(racePayB.status, 201);
    const [raceHookA, raceHookB] = await Promise.all([
      postStripeWebhook(checkoutSessionPayload("checkout.session.completed", { orderId: raceOrderA.body.order.id, transactionId: racePayA.body.payment.transactionId, amount: 9000 })),
      postStripeWebhook(checkoutSessionPayload("checkout.session.completed", { orderId: raceOrderB.body.order.id, transactionId: racePayB.body.payment.transactionId, amount: 9000 })),
    ]);
    assert.deepEqual([raceHookA.status, raceHookB.status].sort((a, b) => a - b), [200, 400], "concurrent paid webhooks allow only one buyer to purchase a listing");
    const raceOrdersAfter = await database.collection("orders").find({ listingId: raceListingId }).toArray();
    assert.equal(raceOrdersAfter.filter((row) => row.paymentStatus === "paid").length, 1);
    assert.equal(raceOrdersAfter.filter((row) => row.paymentStatus !== "paid").length, 1);
    assert.equal((await database.collection("listings").findOne({ _id: raceListingId })).status, "sold");
    const losingRaceOrder = raceOrdersAfter.find((row) => row.paymentStatus !== "paid");
    const losingToken = losingRaceOrder.buyerId.equals(buyer.user._id) ? buyer.token : otherBuyer.token;
    assert.equal((await call(`/api/payments/orders/${losingRaceOrder._id}/reconcile`, { method: "POST", token: losingToken })).status, 409, "reconcile rejects a second buyer when listing is already sold");
    assert.equal((await call(`/api/payments/orders/${losingRaceOrder._id}`, { method: "POST", token: losingToken })).status, 409, "new payment initiation is blocked after listing is sold");
    await assert.rejects(
      database.collection("orders").insertOne({
        _id: new ObjectId(), buyerId: otherBuyer.user._id, sellerId: seller.user._id,
        listingId: raceListingId, amount: 90, status: "confirmed", paymentStatus: "paid",
        shippingAddress, createdAt: new Date(), updatedAt: new Date(),
      }),
      (error) => error?.code === 11000,
      "unique partial index prevents more than one paid order for a listing",
    );

    const reconcileOrder = await call("/api/orders", { method: "POST", token: buyer.token, body: { listingId: reconcileListingId.toString(), shippingAddress } });
    assert.equal(reconcileOrder.status, 201);
    const reconcileOrderId = reconcileOrder.body.order.id;
    const reconcileInit = await call(`/api/payments/orders/${reconcileOrderId}`, { method: "POST", token: buyer.token });
    assert.equal(reconcileInit.status, 201);
    const reconcilePaymentDoc = await database.collection("payments").findOne({ transactionId: reconcileInit.body.payment.transactionId });
    const reconcileSessionId = reconcilePaymentDoc.gatewayResponse.sessionId;
    assert.equal((await call(`/api/payments/orders/${reconcileOrderId}/reconcile`, { method: "POST" })).status, 401);
    assert.equal((await call(`/api/payments/orders/${reconcileOrderId}/reconcile`, { method: "POST", token: otherBuyer.token })).status, 404);
    assert.equal((await call(`/api/payments/orders/${reconcileOrderId}/reconcile`, { method: "POST", token: seller.token })).status, 404);
    const stillOpen = await call(`/api/payments/orders/${reconcileOrderId}/reconcile`, { method: "POST", token: buyer.token, body: { paymentStatus: "paid", sessionId: "cs_evil_fake", amount: 1 } });
    assert.equal(stillOpen.status, 200);
    assert.equal(stillOpen.body.verified, false);
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(reconcileOrderId) })).paymentStatus, "unpaid", "reconcile ignores client body fields");
    stripeSessions.get(reconcileSessionId).status = "complete";
    stripeSessions.get(reconcileSessionId).payment_status = "paid";
    const reconciledPaid = await call(`/api/payments/orders/${reconcileOrderId}/reconcile`, { method: "POST", token: buyer.token });
    assert.equal(reconciledPaid.status, 200);
    assert.equal(reconciledPaid.body.verified, true);
    assert.equal(reconciledPaid.body.reconciled, true);
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(reconcileOrderId) })).paymentStatus, "paid");
    assert.equal((await database.collection("payments").findOne({ _id: reconcilePaymentDoc._id })).gatewayResponse.verification, "verified");
    assert.equal((await database.collection("listings").findOne({ _id: reconcileListingId })).status, "sold");

    const cancelOrder = await call("/api/orders", { method: "POST", token: buyer.token, body: { listingId: cancelListingId.toString(), shippingAddress } });
    assert.equal(cancelOrder.status, 201);
    const cancelOrderId = cancelOrder.body.order.id;
    const cancelInit = await call(`/api/payments/orders/${cancelOrderId}`, { method: "POST", token: buyer.token });
    assert.equal(cancelInit.status, 201);
    const cancelTx = cancelInit.body.payment.transactionId;
    assert.equal((await call(`/api/payments/orders/${cancelOrderId}/cancel`, { method: "POST" })).status, 401);
    assert.equal((await call(`/api/payments/orders/${cancelOrderId}/cancel`, { method: "POST", token: otherBuyer.token })).status, 404);
    assert.equal((await call(`/api/payments/orders/${cancelOrderId}/cancel`, { method: "POST", token: seller.token })).status, 404);
    stripeExpireFailure = true;
    const cancelFailClosed = await call(`/api/payments/orders/${cancelOrderId}/cancel`, { method: "POST", token: buyer.token });
    stripeExpireFailure = false;
    assert.equal(cancelFailClosed.status, 502, "cancel fails closed when Stripe expire fails");
    assert.equal((await database.collection("payments").findOne({ transactionId: cancelTx })).status, "pending");
    const cancelledNow = await call(`/api/payments/orders/${cancelOrderId}/cancel`, { method: "POST", token: buyer.token });
    assert.equal(cancelledNow.status, 200);
    assert.equal(cancelledNow.body.cancelled, true);
    assert.equal(cancelledNow.body.canRetry, true);
    assert.equal(stripeExpireRequests.at(-1).headers.get("idempotency-key"), `expire-session-${cancelTx}`);
    assert.equal((await database.collection("payments").findOne({ transactionId: cancelTx })).gatewayResponse.verification, "gateway-failed");
    const immediateRetry = await call(`/api/payments/orders/${cancelOrderId}`, { method: "POST", token: buyer.token });
    assert.equal(immediateRetry.status, 201, "buyer can immediately retry payment after cancelling Stripe session");
    const immediateRetryDoc = await database.collection("payments").findOne({ transactionId: immediateRetry.body.payment.transactionId });
    stripeSessions.get(immediateRetryDoc.gatewayResponse.sessionId).status = "expired";
    const reconciledExpired = await call(`/api/payments/orders/${cancelOrderId}/reconcile`, { method: "POST", token: buyer.token });
    assert.equal(reconciledExpired.status, 200);
    assert.equal(reconciledExpired.body.paymentStatus, "failed");
    assert.equal((await database.collection("payments").findOne({ _id: immediateRetryDoc._id })).status, "failed");

    const cancelPaidOrder = await call("/api/orders", { method: "POST", token: buyer.token, body: { listingId: cancelPaidListingId.toString(), shippingAddress } });
    assert.equal(cancelPaidOrder.status, 201);
    const cancelPaidInit = await call(`/api/payments/orders/${cancelPaidOrder.body.order.id}`, { method: "POST", token: buyer.token });
    assert.equal(cancelPaidInit.status, 201);
    const cancelPaidDoc = await database.collection("payments").findOne({ transactionId: cancelPaidInit.body.payment.transactionId });
    stripeSessions.get(cancelPaidDoc.gatewayResponse.sessionId).status = "complete";
    stripeSessions.get(cancelPaidDoc.gatewayResponse.sessionId).payment_status = "paid";
    const cancelPaidResult = await call(`/api/payments/orders/${cancelPaidOrder.body.order.id}/cancel`, { method: "POST", token: buyer.token });
    assert.equal(cancelPaidResult.status, 200);
    assert.equal(cancelPaidResult.body.verified, true, "cancel verifies and confirms instead of cancelling an already-paid session");
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(cancelPaidOrder.body.order.id) })).paymentStatus, "paid");
    assert.equal((await database.collection("listings").findOne({ _id: cancelPaidListingId })).status, "sold");

    const callbackFailOrder = await call("/api/orders", {
      method: "POST", token: buyer.token, body: { listingId: callbackFailListingId.toString(), shippingAddress },
    });
    assert.equal(callbackFailOrder.status, 201, JSON.stringify(callbackFailOrder.body));
    const callbackFailOrderId = callbackFailOrder.body.order.id;
    const callbackFailInit = await call(`/api/payments/orders/${callbackFailOrderId}`, { method: "POST", token: buyer.token });
    assert.equal(callbackFailInit.status, 201, JSON.stringify(callbackFailInit.body));
    const callbackFailPayment = await database.collection("payments").findOne({ transactionId: callbackFailInit.body.payment.transactionId });
    const callbackFailSessionId = callbackFailPayment.gatewayResponse.sessionId;
    stripeSessions.get(callbackFailSessionId).status = "complete";
    stripeSessions.get(callbackFailSessionId).payment_status = "paid";
    stripeSessions.get(callbackFailSessionId).amount_total = 100;
    const mismatchedCallback = await call(`/api/payments/callback?session_id=${callbackFailSessionId}`);
    assert.equal(mismatchedCallback.status, 302);
    assert.equal(
      mismatchedCallback.response.headers.get("location"),
      `${process.env.CLIENT_ORIGIN}/dashboard/user/orders/${callbackFailOrderId}?payment=verification-failed`,
    );
    assert.equal((await database.collection("payments").findOne({ _id: callbackFailPayment._id })).status, "pending");
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(callbackFailOrderId) })).paymentStatus, "unpaid");
    assert.equal((await database.collection("listings").findOne({ _id: callbackFailListingId })).status, "approved", "mismatched callback never sells the listing");
    stripeSessions.get(callbackFailSessionId).amount_total = 7000;
    stripeSessions.get(callbackFailSessionId).payment_status = "unpaid";
    stripeSessions.get(callbackFailSessionId).status = "expired";
    const expiredCallback = await call(`/api/payments/callback?session_id=${callbackFailSessionId}`);
    assert.equal(expiredCallback.status, 302);
    assert.equal(
      expiredCallback.response.headers.get("location"),
      `${process.env.CLIENT_ORIGIN}/dashboard/user/orders/${callbackFailOrderId}?payment=fail`,
    );
    assert.equal((await database.collection("payments").findOne({ _id: callbackFailPayment._id })).status, "failed");
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(callbackFailOrderId) })).paymentStatus, "failed");

    const cancelledOrder = await call("/api/orders", { method: "POST", token: buyer.token, body: { listingId: cancelListingId.toString(), shippingAddress } });
    assert.equal(cancelledOrder.status, 201);
    const cancelledOrderId = cancelledOrder.body.order.id;
    stripeCreateFailure = true;
    const failedSession = await call(`/api/payments/orders/${cancelledOrderId}`, { method: "POST", token: buyer.token });
    stripeCreateFailure = false;
    assert.equal(failedSession.status, 502);
    assert.equal((await database.collection("orders").findOne({ _id: new ObjectId(cancelledOrderId) })).paymentStatus, "failed");
    stripeInvalidUrl = true;
    const invalidSessionUrl = await call(`/api/payments/orders/${cancelledOrderId}`, { method: "POST", token: buyer.token });
    stripeInvalidUrl = false;
    assert.equal(invalidSessionUrl.status, 502);
    const failedSessionPayments = await database.collection("payments").find({ orderId: new ObjectId(cancelledOrderId) }).toArray();
    assert.equal(failedSessionPayments.length, 2);
    assert.equal(failedSessionPayments.every((payment) => payment.status === "failed" && payment.gatewayResponse?.verification === "session-creation-failed"), true);
    await database.collection("orders").updateOne({ _id: new ObjectId(cancelledOrderId) }, { $set: { status: "cancelled" } });
    assert.equal((await call(`/api/payments/orders/${cancelledOrderId}`, { method: "POST", token: buyer.token })).status, 409);
    assert.equal((await call(`/api/admin/orders?status=delivered&paymentStatus=paid&from=2020-01-01`, { token: admin.token })).body.orders.some((order) => order.id === orderId), false, "refunded orders are excluded from paid-order filters");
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

  async function call(path, { method = "GET", token, jar, body, rawBody, contentType, parseJson = true, headers = {} } = {}) {
    const response = await globalThis.fetch(`${origin}/${path.replace(/^\//, "")}`, {
      method,
      headers: {
        ...headers,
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

  function stripeSignature(payload, secret = stripeWebhookSecret, timestamp = Math.floor(Date.now() / 1000)) {
    const digest = createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex");
    return `t=${timestamp},v1=${digest}`;
  }

  function checkoutSessionPayload(type, { orderId, transactionId, amount = 8000, currency = "bdt", paymentStatus, ...overrides } = {}) {
    const defaultPaymentStatus = type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded" ? "paid" : "unpaid";
    return JSON.stringify({
      id: `evt_${randomBytes(8).toString("hex")}`,
      object: "event",
      type,
      created: Math.floor(Date.now() / 1000),
      livemode: false,
      pending_webhooks: 1,
      request: { id: null, idempotency_key: null },
      data: {
        object: {
          id: `cs_test_${randomBytes(8).toString("hex")}`,
          object: "checkout.session",
          mode: "payment",
          status: type === "checkout.session.expired" ? "expired" : "complete",
          payment_status: paymentStatus ?? defaultPaymentStatus,
          amount_total: amount,
          currency,
          payment_intent: `pi_test_${transactionId}`,
          client_reference_id: orderId,
          metadata: { orderId, transactionId },
          ...overrides,
        },
      },
    });
  }

  async function postStripeWebhook(payload, { signature = stripeSignature(payload) } = {}) {
    const response = await call("/api/payments/webhook", {
      method: "POST", rawBody: payload, contentType: "application/json", parseJson: true,
      headers: signature ? { "stripe-signature": signature } : {},
    });
    try {
      const event = JSON.parse(payload);
      const session = event.data?.object;
      if (session && session.object === "checkout.session" && session.metadata?.transactionId) {
        const transactionId = session.metadata.transactionId;
        for (const [, s] of stripeSessions.entries()) {
          if (s.metadata?.transactionId === transactionId) {
            if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
              s.payment_status = "paid";
              s.status = "complete";
            } else if (event.type === "checkout.session.expired") {
              s.status = "expired";
              s.payment_status = "unpaid";
            } else if (event.type === "checkout.session.async_payment_failed") {
              s.payment_status = "unpaid";
            }
            break;
          }
        }
      }
    } catch {}
    return response;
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
