import { randomBytes } from "node:crypto";
import { Router, type RequestHandler } from "express";
import Stripe from "stripe";
import { ObjectId, type Document } from "mongodb";
import { createMongoClient, getMongoDatabase } from "../../config/mongodb.ts";
import { getBetterAuthUrl, getClientOrigin, getStripeSecretKey, getStripeWebhookSecret } from "../../config/env.ts";
import { authenticate } from "../../middleware/authenticate.ts";
import { authorizeRole } from "../../middleware/authorizeRole.ts";

export const paymentRoutes = Router();

const paymentMethod = "Stripe";
const currency = "BDT";
const stripeCurrency = "bdt";
const stripeCheckoutHost = "checkout.stripe.com";

type PaymentOutcome = "processed" | "ignored" | "rejected";
type VerificationResult = { orderId: string; success: boolean; outcome: PaymentOutcome; reason?: "listing-sold" | "mismatch" | "duplicate" | "cancelled" };

function isDuplicateKeyError(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && (error as { code?: unknown }).code === 11000);
}
function isStripeAmountTooSmall(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && (error as { code?: unknown }).code === "amount_too_small");
}
function storedSessionId(payment: Document | null | undefined): string | undefined {
  const gateway = payment?.gatewayResponse as Record<string, unknown> | undefined;
  const sessionId = gateway?.sessionId;
  return typeof sessionId === "string" && sessionId.startsWith("cs_") ? sessionId : undefined;
}

function stripeClient(): Stripe {
  return new Stripe(getStripeSecretKey(), {
    httpClient: Stripe.createFetchHttpClient(),
    maxNetworkRetries: 0,
    timeout: 15_000,
  });
}

function safeGatewayResponse(): Record<string, string> { return { verification: "verified" }; }
function stripePaymentIntentId(value: unknown): string | undefined {
  if (typeof value === "string" && value.startsWith("pi_")) return value;
  if (value && typeof value === "object" && "id" in value) {
    const id = (value as { id?: unknown }).id;
    if (typeof id === "string" && id.startsWith("pi_")) return id;
  }
  return undefined;
}
function storedPaymentIntentId(payment: Document | null | undefined): string | undefined {
  const gateway = payment?.gatewayResponse as Record<string, unknown> | undefined;
  return stripePaymentIntentId(gateway?.paymentIntentId);
}
function minorUnits(value: unknown): number | undefined {
  const amount = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  if (!Number.isFinite(amount) || amount < 0) return undefined;
  return Math.round(amount * 100);
}
function validObjectId(value: unknown): ObjectId | undefined {
  return typeof value === "string" && ObjectId.isValid(value) ? new ObjectId(value) : undefined;
}
function clientOrderUrl(orderId: string, result: string): string {
  const clientOrigin = getClientOrigin().replace(/\/$/, "");
  return `${clientOrigin}/dashboard/user/orders/${encodeURIComponent(orderId)}?payment=${encodeURIComponent(result)}`;
}
function checkoutSessionUrl(session: Stripe.Checkout.Session): URL | undefined {
  if (typeof session.url !== "string") return undefined;
  let url: URL;
  try { url = new URL(session.url); } catch { return undefined; }
  if (url.protocol !== "https:" || url.hostname !== stripeCheckoutHost) return undefined;
  return url;
}
function checkoutMetadata(session: Stripe.Checkout.Session): { transactionId: string; orderId: string } | undefined {
  const transactionId = session.metadata?.transactionId;
  const orderId = session.metadata?.orderId;
  if (typeof transactionId !== "string" || !transactionId || typeof orderId !== "string" || !orderId) return undefined;
  return { transactionId, orderId };
}
function sessionMatchesPayment(session: Stripe.Checkout.Session, payment: Document, order: Document): boolean {
  const metadata = checkoutMetadata(session);
  if (!metadata) return false;
  const paymentOrderId = payment.orderId?.toString();
  if (!paymentOrderId || metadata.transactionId !== payment.transactionId || metadata.orderId !== paymentOrderId) return false;
  if (session.client_reference_id !== paymentOrderId) return false;
  if (String(session.currency ?? "").toLowerCase() !== stripeCurrency) return false;
  const expected = minorUnits(order.amount);
  if (expected === undefined || minorUnits(payment.amount) !== expected || session.amount_total !== expected) return false;
  return true;
}

async function markSessionCreationFailed(paymentId: ObjectId, orderId: ObjectId, buyerId: ObjectId): Promise<void> {
  const db = getMongoDatabase();
  await db.collection("payments").updateOne(
    { _id: paymentId, status: "pending" },
    { $set: { status: "failed", gatewayResponse: { verification: "session-creation-failed" } } },
  );
  await db.collection("orders").updateOne(
    { _id: orderId, buyerId, status: "pending", paymentStatus: "unpaid" },
    { $set: { paymentStatus: "failed", updatedAt: new Date() } },
  );
}

async function verifyAndRecord(checkoutSession: Stripe.Checkout.Session): Promise<VerificationResult> {
  const metadata = checkoutMetadata(checkoutSession);
  if (!metadata) return { orderId: "", success: false, outcome: "ignored" };

  const db = getMongoDatabase();
  const payment = await db.collection("payments").findOne({ transactionId: metadata.transactionId });
  if (!payment) return { orderId: "", success: false, outcome: "ignored" };
  const orderId = payment.orderId.toString();
  const order = await db.collection("orders").findOne({ _id: payment.orderId });
  if (!order) return { orderId, success: false, outcome: "rejected" };
  if (!sessionMatchesPayment(checkoutSession, payment, order) || checkoutSession.payment_status !== "paid") {
    return { orderId, success: false, outcome: "rejected" };
  }
  if (payment.status === "paid") {
    return { orderId, success: order.paymentStatus === "paid", outcome: order.paymentStatus === "paid" ? "processed" : "rejected" };
  }
  if (order.status === "cancelled") return { orderId, success: false, outcome: "rejected" };

  const mongoSession = createMongoClient().startSession();
  try {
    let applied = false;
    let reason: VerificationResult["reason"];
    try {
      await mongoSession.withTransaction(async () => {
        reason = undefined;
        const freshOrder = await db.collection("orders").findOne({ _id: payment.orderId }, { session: mongoSession });
        const freshPayment = await db.collection("payments").findOne({ _id: payment._id }, { session: mongoSession });
        if (!freshOrder || !freshPayment || freshPayment.status === "paid") return;
        if (freshOrder.status === "cancelled") { reason = "cancelled"; return; }
        const expected = minorUnits(freshOrder.amount);
        if (expected === undefined || checkoutSession.amount_total !== expected || minorUnits(freshPayment.amount) !== expected) {
          reason = "mismatch";
          return;
        }
        const alreadyPaid = await db.collection("payments").findOne({ orderId: payment.orderId, status: "paid" }, { session: mongoSession });
        if (alreadyPaid && !alreadyPaid._id.equals(freshPayment._id)) {
          reason = "duplicate";
          return;
        }
        const otherPaidOrder = await db.collection("orders").findOne(
          { listingId: freshOrder.listingId, paymentStatus: "paid", _id: { $ne: freshOrder._id } },
          { session: mongoSession, projection: { _id: 1 } },
        );
        if (otherPaidOrder) {
          reason = "listing-sold";
          return;
        }
        const now = new Date();
        const claimedListing = await db.collection("listings").findOneAndUpdate(
          { _id: freshOrder.listingId, sellerId: freshOrder.sellerId, status: "approved" },
          { $set: { status: "sold", updatedAt: now } },
          { session: mongoSession, returnDocument: "after" },
        );
        if (!claimedListing) {
          reason = "listing-sold";
          return;
        }
        const updatedOrder = await db.collection("orders").updateOne(
          { _id: payment.orderId, status: "pending", paymentStatus: { $in: ["unpaid", "failed"] }, amount: freshOrder.amount },
          { $set: { status: "confirmed", paymentStatus: "paid", updatedAt: now } }, { session: mongoSession },
        );
        if (updatedOrder.modifiedCount !== 1) throw new Error("Order status changed during verification.");
        const updatedPayment = await db.collection("payments").updateOne(
          { _id: freshPayment._id, status: { $in: ["pending", "failed"] } },
          {
            $set: {
              status: "paid",
              gatewayResponse: {
                ...safeGatewayResponse(),
                ...(storedSessionId(freshPayment) ? { sessionId: storedSessionId(freshPayment)! } : {}),
                ...(stripePaymentIntentId(checkoutSession.payment_intent)
                  ? { paymentIntentId: stripePaymentIntentId(checkoutSession.payment_intent)! }
                  : {}),
              },
            },
          },
          { session: mongoSession },
        );
        if (updatedPayment.modifiedCount !== 1) throw new Error("Payment status changed during verification.");
        applied = true;
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const currentListing = await db.collection("listings").findOne({ _id: order.listingId }, { projection: { status: 1 } });
        return {
          orderId,
          success: false,
          outcome: "rejected",
          reason: currentListing?.status === "sold" ? "listing-sold" : "duplicate",
        };
      }
      throw error;
    }
    if (!applied) {
      const fresh = await db.collection("payments").findOne({ _id: payment._id });
      const freshOrder = await db.collection("orders").findOne({ _id: payment.orderId });
      const success = fresh?.status === "paid" && freshOrder?.paymentStatus === "paid";
      return { orderId, success, outcome: success ? "processed" : "rejected", ...(success ? {} : { reason }) };
    }
    return { orderId, success: true, outcome: "processed" };
  } finally { await mongoSession.endSession(); }
}

async function recordFailedPayment(checkoutSession: Stripe.Checkout.Session): Promise<PaymentOutcome> {
  const metadata = checkoutMetadata(checkoutSession);
  if (!metadata) return "ignored";

  const db = getMongoDatabase();
  const payment = await db.collection("payments").findOne({ transactionId: metadata.transactionId });
  if (!payment) return "ignored";
  const order = await db.collection("orders").findOne({ _id: payment.orderId });
  if (!order || !sessionMatchesPayment(checkoutSession, payment, order)) return "rejected";
  if (payment.status === "paid") return "ignored";

  const updatedPayment = await db.collection("payments").findOneAndUpdate(
    { _id: payment._id, status: "pending" },
    { $set: { status: "failed", gatewayResponse: { verification: "gateway-failed" } } },
    { returnDocument: "after" },
  );
  if (!updatedPayment) return "ignored";
  await db.collection("orders").updateOne(
    { _id: payment.orderId, status: "pending", paymentStatus: "unpaid" },
    { $set: { paymentStatus: "failed", updatedAt: new Date() } },
  );
  return "processed";
}

async function recordSuccessfulRefund(refund: {
  id?: unknown;
  status?: unknown;
  amount?: unknown;
  currency?: unknown;
  payment_intent?: unknown;
  metadata?: unknown;
}): Promise<PaymentOutcome> {
  const metadata = refund.metadata && typeof refund.metadata === "object"
    ? refund.metadata as Record<string, unknown>
    : undefined;
  const orderId = validObjectId(metadata?.orderId);
  const requestId = metadata?.refundRequestId;
  const transactionId = metadata?.transactionId;
  const refundId = refund.id;
  const paymentIntentId = stripePaymentIntentId(refund.payment_intent);
  if (
    !orderId || typeof requestId !== "string" || !ObjectId.isValid(requestId) ||
    typeof transactionId !== "string" || typeof refundId !== "string" ||
    refund.status !== "succeeded" || String(refund.currency).toLowerCase() !== stripeCurrency ||
    !paymentIntentId
  ) return "rejected";

  const db = getMongoDatabase();
  const payment = await db.collection("payments").findOne({ orderId, transactionId });
  const order = await db.collection("orders").findOne({ _id: orderId });
  if (!payment || !order) return "rejected";
  const expectedAmount = minorUnits(payment.amount);
  if (
    expectedAmount === undefined || refund.amount !== expectedAmount ||
    order.amount !== payment.amount || storedPaymentIntentId(payment) !== paymentIntentId
  ) return "rejected";

  const initialRequests = Array.isArray(order.refundRequests)
    ? order.refundRequests as Array<Record<string, unknown>>
    : [];
  const initialRequest = initialRequests.find((item) => item.id === requestId);
  if (!initialRequest || !["pending", "processing"].includes(String(initialRequest.status))) {
    return payment.status === "refunded" && order.paymentStatus === "refunded" ? "processed" : "rejected";
  }

  const session = createMongoClient().startSession();
  try {
    let updated = false;
    await session.withTransaction(async () => {
      updated = false;
      const freshOrder = await db.collection("orders").findOne({ _id: orderId }, { session });
      const freshPayment = await db.collection("payments").findOne({ _id: payment._id }, { session });
      if (!freshOrder || !freshPayment) return;
      const requests = Array.isArray(freshOrder.refundRequests)
        ? freshOrder.refundRequests as Array<Record<string, unknown>>
        : [];
      const matchingRequest = requests.find((item) => item.id === requestId);
      if (freshPayment.status === "refunded" && freshOrder.paymentStatus === "refunded" && matchingRequest?.status === "approved") {
        updated = true;
        return;
      }
      if (
        freshPayment.status !== "paid" || freshOrder.paymentStatus !== "paid" ||
        !matchingRequest || !["pending", "processing"].includes(String(matchingRequest.status)) ||
        storedPaymentIntentId(freshPayment) !== paymentIntentId
      ) return;

      const now = new Date();
      const orderResult = await db.collection("orders").updateOne(
        {
          _id: orderId, paymentStatus: "paid", status: { $nin: ["cancelled", "refunded"] },
          refundRequests: { $elemMatch: { id: requestId, status: { $in: ["pending", "processing"] } } },
        },
        {
          $set: {
            status: "refunded",
            paymentStatus: "refunded",
            updatedAt: now,
            "refundRequests.$.status": "approved",
            "refundRequests.$.refundId": refundId,
            "refundRequests.$.reviewedAt": now,
          },
        },
        { session },
      );
      if (orderResult.modifiedCount !== 1) return;
      const paymentResult = await db.collection("payments").updateOne(
        { _id: freshPayment._id, status: "paid" },
        {
          $set: {
            status: "refunded",
            gatewayResponse: {
              verification: "refunded",
              ...(storedSessionId(freshPayment) ? { sessionId: storedSessionId(freshPayment)! } : {}),
              paymentIntentId,
              refundId,
            },
          },
        },
        { session },
      );
      if (paymentResult.modifiedCount !== 1) throw new Error("Payment status changed while recording a confirmed refund.");
      updated = true;
    });
    if (!updated) return "rejected";
    return "processed";
  } finally { await session.endSession(); }
}

async function processStripeEvent(event: Stripe.Event): Promise<PaymentOutcome> {
  const eventObject = event.data?.object as Document | undefined;
  if (event.type === "refund.updated" && eventObject?.object === "refund") {
    return recordSuccessfulRefund(eventObject);
  }
  if (event.type === "charge.refunded" && eventObject?.object === "charge") {
    const refunds = eventObject.refunds as { data?: Document[] } | undefined;
    const refund = refunds?.data?.find((item) => item.status === "succeeded");
    if (!refund || eventObject.refunded !== true || eventObject.amount_refunded !== eventObject.amount) return "ignored";
    return recordSuccessfulRefund({
      ...refund,
      payment_intent: eventObject.payment_intent,
    });
  }
  const checkoutSession = eventObject as Stripe.Checkout.Session | undefined;
  if (!checkoutSession || checkoutSession.object !== "checkout.session") return "ignored";

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    if (checkoutSession.payment_status !== "paid") return event.type === "checkout.session.completed" ? "ignored" : "rejected";
    const result = await verifyAndRecord(checkoutSession);
    return result.outcome;
  }
  if (event.type === "checkout.session.async_payment_failed" || event.type === "checkout.session.expired") {
    return recordFailedPayment(checkoutSession);
  }
  return "ignored";
}

export const stripeWebhookHandler: RequestHandler = async (request, response, next) => {
  try {
    const signature = request.headers["stripe-signature"];
    if (typeof signature !== "string" || !Buffer.isBuffer(request.body)) {
      response.status(400).json({ error: "Invalid Stripe webhook request." });
      return;
    }
    let webhookSecret: string;
    try { webhookSecret = getStripeWebhookSecret(); }
    catch { response.status(503).json({ error: "Online payments are not configured." }); return; }

    let event: Stripe.Event;
    try {
      event = Stripe.webhooks.constructEvent(request.body, signature, webhookSecret);
    } catch {
      response.status(400).json({ error: "Invalid Stripe webhook signature." });
      return;
    }

    const outcome = await processStripeEvent(event);
    if (outcome === "rejected") {
      response.status(400).json({ error: "Payment verification failed." });
      return;
    }
    response.json({ received: true });
  } catch (error) { next(error); }
};

paymentRoutes.get("/callback", async (request, response, next) => {
  try {
    const sessionId = typeof request.query.session_id === "string" ? request.query.session_id : "";
    if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
      response.status(400).json({ error: "Invalid payment callback session." });
      return;
    }
    let session: Stripe.Checkout.Session;
    try {
      session = await stripeClient().checkout.sessions.retrieve(sessionId);
    } catch (error) {
      if (error instanceof Error && error.message.includes("not configured")) {
        response.status(503).json({ error: "Online payments are not configured." });
        return;
      }
      response.status(502).json({ error: "Could not verify the payment session with Stripe." });
      return;
    }
    const metadata = checkoutMetadata(session);
    if (!metadata || !validObjectId(metadata.orderId)) {
      response.status(400).json({ error: "Payment callback could not be verified." });
      return;
    }
    const orderId = metadata.orderId;
    if (session.payment_status === "paid") {
      const result = await verifyAndRecord(session);
      response.redirect(302, clientOrderUrl(orderId, result.success ? "success" : "verification-failed"));
      return;
    }
    if (session.status === "expired") {
      await recordFailedPayment(session);
      response.redirect(302, clientOrderUrl(orderId, "fail"));
      return;
    }
    response.redirect(302, clientOrderUrl(orderId, "verification-pending"));
  } catch (error) { next(error); }
});

paymentRoutes.post("/orders/:orderId", authenticate, authorizeRole("user", "seller"), async (request, response, next) => {
  try {
    const orderId = validObjectId(request.params.orderId);
    if (!orderId) { response.status(404).json({ error: "Order not found." }); return; }
    const db = getMongoDatabase();
    const order = await db.collection("orders").findOne({ _id: orderId, buyerId: request.authUser!._id });
    if (!order) { response.status(404).json({ error: "Order not found." }); return; }
    if (order.status === "cancelled" || order.status !== "pending" || !["unpaid", "failed"].includes(order.paymentStatus)) {
      response.status(409).json({ error: "Payment cannot be initiated for this order." }); return;
    }
    const orderAmount = minorUnits(order.amount);
    if (typeof order.amount !== "number" || !Number.isFinite(order.amount) || order.amount <= 0 || orderAmount === undefined) {
      response.status(409).json({ error: "Order amount is invalid." }); return;
    }
    const [listing, seller, paidOrderForListing] = await Promise.all([
      db.collection("listings").findOne({ _id: order.listingId, sellerId: order.sellerId }, { projection: { _id: 1, categoryId: 1, status: 1 } }),
      db.collection("users").findOne({ _id: order.sellerId, role: "seller", sellerStatus: "approved", isBanned: { $ne: true } }, { projection: { _id: 1 } }),
      db.collection("orders").findOne({ listingId: order.listingId, paymentStatus: "paid", _id: { $ne: orderId } }, { projection: { _id: 1 } }),
    ]);
    if (listing?.status === "sold" || paidOrderForListing) {
      response.status(409).json({ error: "This listing has already been sold." }); return;
    }
    if (!listing || listing.status !== "approved" || !seller || !await db.collection("categories").findOne({ _id: listing.categoryId, isActive: true }, { projection: { _id: 1 } })) {
      response.status(409).json({ error: "The listing is no longer valid for payment." }); return;
    }
    const existingPending = await db.collection("payments").findOne({ orderId, status: "pending" });
    if (existingPending) { response.status(409).json({ error: "A payment attempt is already pending for this order." }); return; }

    const stripe = stripeClient();
    const transactionId = `BD${randomBytes(16).toString("hex")}`;
    const buyer = request.authUser!;
    const payment = {
      _id: new ObjectId(), orderId, transactionId, amount: order.amount,
      method: paymentMethod, status: "pending", gatewayResponse: {}, createdAt: new Date(),
    };
    const reservation = createMongoClient().startSession();
    let reserved = false;
    try {
      await reservation.withTransaction(async () => {
        reserved = false;
        const freshOrder = await db.collection("orders").findOne(
          { _id: orderId, buyerId: buyer._id, status: "pending", paymentStatus: { $in: ["unpaid", "failed"] } },
          { session: reservation },
        );
        if (!freshOrder || freshOrder.amount !== order.amount) return;
        if (await db.collection("payments").findOne({ orderId, status: "pending" }, { session: reservation, projection: { _id: 1 } })) return;
        await db.collection("payments").insertOne(payment, { session: reservation });
        const touchedOrder = await db.collection("orders").updateOne(
          { _id: orderId, buyerId: buyer._id, status: "pending", paymentStatus: { $in: ["unpaid", "failed"] } },
          { $set: { updatedAt: new Date() } },
          { session: reservation },
        );
        if (touchedOrder.modifiedCount !== 1) throw new Error("Order changed during payment reservation.");
        reserved = true;
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        response.status(409).json({ error: "A payment attempt is already pending for this order." });
        return;
      }
      throw error;
    } finally { await reservation.endSession(); }
    if (!reserved) { response.status(409).json({ error: "Payment cannot be initiated for this order." }); return; }

    let checkoutSession: Stripe.Checkout.Session;
    try {
      checkoutSession = await stripe.checkout.sessions.create({
        mode: "payment",
        line_items: [{
          quantity: 1,
          price_data: {
            currency: stripeCurrency,
            unit_amount: orderAmount,
            product_data: { name: "Marketplace order" },
          },
        }],
        customer_email: buyer.email,
        client_reference_id: orderId.toString(),
        metadata: { orderId: orderId.toString(), transactionId },
        payment_intent_data: { metadata: { orderId: orderId.toString(), transactionId } },
        success_url: `${getBetterAuthUrl()}/api/payments/callback?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: clientOrderUrl(orderId.toString(), "cancel"),
      }, { idempotencyKey: `checkout-session-${transactionId}` });
    } catch (error) {
      await markSessionCreationFailed(payment._id, orderId, buyer._id);
      if (isStripeAmountTooSmall(error)) {
        response.status(409).json({ error: "This order amount is below Stripe's minimum supported charge amount." }); return;
      }
      response.status(502).json({ error: "The payment gateway could not start checkout." }); return;
    }
    const gatewayUrl = checkoutSessionUrl(checkoutSession);
    if (typeof checkoutSession.id !== "string" || !checkoutSession.id || !gatewayUrl) {
      await markSessionCreationFailed(payment._id, orderId, buyer._id);
      response.status(502).json({ error: "The payment gateway did not return a valid checkout URL." }); return;
    }
    await db.collection("payments").updateOne(
      { _id: payment._id, status: "pending" },
      { $set: { gatewayResponse: { sessionId: checkoutSession.id } } },
    );
    response.status(201).json({ payment: { id: payment._id.toString(), transactionId, amount: payment.amount, method: payment.method, status: payment.status }, paymentUrl: gatewayUrl.toString() });
  } catch (error) {
    if (error instanceof Error && error.message.includes("not configured")) { response.status(503).json({ error: "Online payments are not configured." }); return; }
    next(error);
  }
});

paymentRoutes.post("/orders/:orderId/cancel", authenticate, authorizeRole("user", "seller"), async (request, response, next) => {
  try {
    const orderId = validObjectId(request.params.orderId);
    if (!orderId) { response.status(404).json({ error: "Order not found." }); return; }
    const db = getMongoDatabase();
    const order = await db.collection("orders").findOne({ _id: orderId, buyerId: request.authUser!._id });
    if (!order) { response.status(404).json({ error: "Order not found." }); return; }
    if (order.paymentStatus === "paid") {
      response.status(409).json({ error: "This order has already been paid.", paymentStatus: "paid", verified: true }); return;
    }
    if (order.status !== "pending") {
      response.status(409).json({ error: "Only a pending order payment attempt can be cancelled." }); return;
    }
    const pendingPayment = await db.collection("payments").findOne({ orderId, status: "pending" });
    if (!pendingPayment) {
      response.json({ cancelled: false, paymentStatus: order.paymentStatus, canRetry: ["unpaid", "failed"].includes(order.paymentStatus) });
      return;
    }

    const sessionId = storedSessionId(pendingPayment);
    if (sessionId) {
      const stripe = stripeClient();
      let session: Stripe.Checkout.Session;
      try {
        session = await stripe.checkout.sessions.retrieve(sessionId);
      } catch {
        response.status(502).json({ error: "Could not verify the pending checkout session with Stripe. Please try again." });
        return;
      }
      if (session.payment_status === "paid") {
        const result = await verifyAndRecord(session);
        if (result.success) {
          response.json({ cancelled: false, verified: true, paymentStatus: "paid", orderStatus: "confirmed", canRetry: false });
          return;
        }
        response.status(409).json({
          error: result.reason === "listing-sold"
            ? "This listing has already been sold. Do not retry payment."
            : "This payment session could not be cancelled safely.",
        });
        return;
      }
      if (session.status === "open") {
        try {
          await stripe.checkout.sessions.expire(sessionId, {}, { idempotencyKey: `expire-session-${pendingPayment.transactionId}` });
        } catch {
          response.status(502).json({ error: "Could not expire the pending Stripe Checkout session. Please try again." });
          return;
        }
      }
    }

    const updatedPayment = await db.collection("payments").findOneAndUpdate(
      { _id: pendingPayment._id, status: "pending" },
      { $set: { status: "failed", gatewayResponse: { verification: "gateway-failed" } } },
      { returnDocument: "after" },
    );
    if (!updatedPayment) {
      const freshOrder = await db.collection("orders").findOne({ _id: orderId });
      if (freshOrder?.paymentStatus === "paid") {
        response.json({ cancelled: false, verified: true, paymentStatus: "paid", orderStatus: freshOrder.status, canRetry: false });
        return;
      }
      response.json({ cancelled: false, paymentStatus: freshOrder?.paymentStatus ?? order.paymentStatus, canRetry: ["unpaid", "failed"].includes(freshOrder?.paymentStatus ?? "") });
      return;
    }
    await db.collection("orders").updateOne(
      { _id: orderId, status: "pending", paymentStatus: "unpaid" },
      { $set: { paymentStatus: "failed", updatedAt: new Date() } },
    );
    response.json({ cancelled: true, verified: false, paymentStatus: "failed", canRetry: true });
  } catch (error) {
    if (error instanceof Error && error.message.includes("not configured")) { response.status(503).json({ error: "Online payments are not configured." }); return; }
    next(error);
  }
});

paymentRoutes.post("/orders/:orderId/reconcile", authenticate, authorizeRole("user", "seller"), async (request, response, next) => {
  try {
    const orderId = validObjectId(request.params.orderId);
    if (!orderId) { response.status(404).json({ error: "Order not found." }); return; }
    const db = getMongoDatabase();
    const order = await db.collection("orders").findOne({ _id: orderId, buyerId: request.authUser!._id });
    if (!order) { response.status(404).json({ error: "Order not found." }); return; }
    if (order.paymentStatus === "paid") {
      response.json({ verified: true, reconciled: false, paymentStatus: "paid", orderStatus: order.status });
      return;
    }
    const candidatePayment = await db.collection("payments").findOne({ orderId, status: "pending" })
      ?? await db.collection("payments").findOne({ orderId, "gatewayResponse.sessionId": { $type: "string" } }, { sort: { createdAt: -1 } });
    const sessionId = storedSessionId(candidatePayment);
    if (!sessionId) {
      response.json({ verified: false, reconciled: false, paymentStatus: order.paymentStatus, orderStatus: order.status });
      return;
    }

    const stripe = stripeClient();
    let session: Stripe.Checkout.Session;
    try {
      session = await stripe.checkout.sessions.retrieve(sessionId);
    } catch {
      response.status(502).json({ error: "Could not reach Stripe to reconcile payment status." });
      return;
    }

    if (session.payment_status === "paid") {
      const result = await verifyAndRecord(session);
      if (result.success) {
        const freshOrder = await db.collection("orders").findOne({ _id: orderId });
        response.json({ verified: true, reconciled: true, paymentStatus: "paid", orderStatus: freshOrder?.status ?? "confirmed" });
        return;
      }
      response.status(409).json({
        verified: false,
        reconciled: false,
        error: result.reason === "listing-sold"
          ? "This listing has already been sold to another buyer. Do not retry payment."
          : "Payment verification failed. No paid status was recorded.",
      });
      return;
    }

    if (session.status === "expired") {
      const outcome = await recordFailedPayment(session);
      const freshOrder = await db.collection("orders").findOne({ _id: orderId });
      response.json({
        verified: false,
        reconciled: outcome === "processed",
        paymentStatus: freshOrder?.paymentStatus ?? order.paymentStatus,
        orderStatus: freshOrder?.status ?? order.status,
        sessionStatus: session.status,
      });
      return;
    }

    response.json({
      verified: false,
      reconciled: false,
      paymentStatus: order.paymentStatus,
      orderStatus: order.status,
      sessionStatus: session.status ?? "open",
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("not configured")) { response.status(503).json({ error: "Online payments are not configured." }); return; }
    next(error);
  }
});

paymentRoutes.post("/orders/:orderId/refunds", authenticate, authorizeRole("user", "seller"), async (request, response, next) => {
  try {
    const orderId = validObjectId(request.params.orderId);
    if (!orderId) { response.status(404).json({ error: "Order not found." }); return; }
    const db = getMongoDatabase();
    const order = await db.collection("orders").findOne({ _id: orderId, buyerId: request.authUser!._id });
    if (!order) { response.status(404).json({ error: "Order not found." }); return; }
    if (order.paymentStatus !== "paid" || ["cancelled", "refunded"].includes(String(order.status))) {
      response.status(409).json({ error: "A refund may only be requested for a paid order." }); return;
    }
    if (!await db.collection("payments").findOne({ orderId, status: "paid" }, { projection: { _id: 1 } })) {
      response.status(409).json({ error: "A verified paid transaction is required before requesting a refund." }); return;
    }
    const refundRequest = { id: new ObjectId().toString(), status: "pending", requestedAt: new Date() };
    const updated = await db.collection("orders").findOneAndUpdate(
      {
        _id: orderId,
        buyerId: request.authUser!._id,
        paymentStatus: "paid",
        status: { $nin: ["cancelled", "refunded"] },
        refundRequests: { $not: { $elemMatch: { status: { $in: ["pending", "processing"] } } } },
      },
      [{
        $set: {
          refundRequests: { $concatArrays: [{ $ifNull: ["$refundRequests", []] }, [refundRequest]] },
          updatedAt: new Date(),
        },
      }],
      { returnDocument: "after" },
    );
    if (!updated) { response.status(409).json({ error: "A refund request is already awaiting review." }); return; }
    response.status(201).json({ refundRequest });
  } catch (error) { next(error); }
});

paymentRoutes.patch("/admin/orders/:orderId/refunds/:requestId", authenticate, authorizeRole("admin"), async (request, response, next) => {
  try {
    const orderId = validObjectId(request.params.orderId);
    const requestId = validObjectId(request.params.requestId);
    if (!orderId || !requestId) { response.status(404).json({ error: "Refund request not found." }); return; }
    const decision = request.body?.decision;
    if (decision !== "approved" && decision !== "rejected") {
      response.status(400).json({ error: "decision must be approved or rejected." }); return;
    }
    const db = getMongoDatabase();
    const order = await db.collection("orders").findOne({ _id: orderId });
    if (!order) { response.status(404).json({ error: "Refund request not found." }); return; }
    const requests = Array.isArray(order.refundRequests)
      ? order.refundRequests as Array<Record<string, unknown>>
      : [];
    const refundRequest = requests.find((item) => item.id === requestId.toString());
    if (!refundRequest) { response.status(404).json({ error: "Refund request not found." }); return; }
    if (decision === "rejected") {
      if (refundRequest.status !== "pending" || order.paymentStatus !== "paid") {
        response.status(409).json({ error: "Only pending refund requests for paid orders can be rejected." }); return;
      }
      const reviewedAt = new Date();
      const rejected = await db.collection("orders").findOneAndUpdate(
        {
          _id: orderId,
          paymentStatus: "paid",
          refundRequests: { $elemMatch: { id: requestId.toString(), status: "pending" } },
        },
        {
          $set: {
            "refundRequests.$.status": "rejected",
            "refundRequests.$.reviewedBy": request.authUser!._id,
            "refundRequests.$.reviewedAt": reviewedAt,
            updatedAt: reviewedAt,
          },
        },
        { returnDocument: "after" },
      );
      if (!rejected) { response.status(409).json({ error: "The refund request is no longer pending." }); return; }
      response.json({ refundRequest: { id: requestId.toString(), status: "rejected", reviewedAt } });
      return;
    }
    if (!["pending", "processing"].includes(String(refundRequest.status)) || order.paymentStatus !== "paid") {
      if (refundRequest.status === "approved" && order.paymentStatus === "refunded") {
        response.json({ refundRequest: { id: requestId.toString(), status: "approved", refundId: refundRequest.refundId } });
        return;
      }
      response.status(409).json({ error: "Only pending refund requests for paid orders can be approved." }); return;
    }
    const payment = await db.collection("payments").findOne({ orderId, status: "paid" });
    if (!payment) { response.status(409).json({ error: "A verified paid transaction is required for refund." }); return; }

    let paymentIntentId = storedPaymentIntentId(payment);
    if (!paymentIntentId) {
      const sessionId = storedSessionId(payment);
      if (!sessionId) { response.status(409).json({ error: "Stripe payment details are unavailable; no refund was attempted." }); return; }
      let checkoutSession: Stripe.Checkout.Session;
      try { checkoutSession = await stripeClient().checkout.sessions.retrieve(sessionId); }
      catch {
        response.status(502).json({ error: "Could not verify the paid Stripe session. No refund was attempted." });
        return;
      }
      if (checkoutSession.payment_status !== "paid" || !sessionMatchesPayment(checkoutSession, payment, order)) {
        response.status(409).json({ error: "The Stripe session does not match the paid order. No refund was attempted." });
        return;
      }
      paymentIntentId = stripePaymentIntentId(checkoutSession.payment_intent);
    }
    if (!paymentIntentId) {
      response.status(409).json({ error: "Stripe payment details are unavailable; no refund was attempted." });
      return;
    }

    const reviewedAt = new Date();
    const processing = await db.collection("orders").findOneAndUpdate(
      {
        _id: orderId,
        paymentStatus: "paid",
        refundRequests: { $elemMatch: { id: requestId.toString(), status: { $in: ["pending", "processing"] } } },
      },
      {
        $set: {
          "refundRequests.$.status": "processing",
          "refundRequests.$.reviewedBy": request.authUser!._id,
          "refundRequests.$.reviewedAt": reviewedAt,
          updatedAt: reviewedAt,
        },
      },
      { returnDocument: "after" },
    );
    if (!processing) { response.status(409).json({ error: "The refund request is no longer pending." }); return; }

    let refund: Stripe.Refund;
    try {
      refund = await stripeClient().refunds.create({
        payment_intent: paymentIntentId,
        metadata: {
          orderId: orderId.toString(),
          transactionId: payment.transactionId,
          refundRequestId: requestId.toString(),
        },
      }, { idempotencyKey: `refund-${payment.transactionId}-${requestId.toString()}` });
    } catch {
      response.status(502).json({ error: "Stripe could not confirm the refund. Order and payment statuses remain unchanged." });
      return;
    }
    if (refund.status !== "succeeded") {
      response.status(502).json({ error: "Stripe has not confirmed the refund. Order and payment statuses remain unchanged.", refundStatus: refund.status });
      return;
    }
    const outcome = await recordSuccessfulRefund(refund);
    if (outcome !== "processed") {
      response.status(409).json({ error: "Stripe reported a refund, but the order state could not be safely reconciled." });
      return;
    }
    response.json({ refundRequest: { id: requestId.toString(), status: "approved", refundId: refund.id } });
  } catch (error) {
    if (error instanceof Error && error.message.includes("not configured")) {
      response.status(503).json({ error: "Online payments are not configured." }); return;
    }
    next(error);
  }
});

paymentRoutes.get("/", authenticate, authorizeRole("user", "seller", "admin"), async (request, response, next) => {
  try {
    const db = getMongoDatabase();
    let orderFilter: Document = {};
    if (request.authUser!.role !== "admin") {
      const orders = await db.collection("orders").find({ $or: [{ buyerId: request.authUser!._id }, ...(request.authUser!.role === "seller" && request.authUser!.sellerStatus === "approved" ? [{ sellerId: request.authUser!._id }] : [])] }, { projection: { _id: 1 } }).toArray();
      orderFilter = { orderId: { $in: orders.map((order) => order._id) } };
    }
    const payments = await db.collection("payments").find(orderFilter).sort({ createdAt: -1 }).limit(200).toArray();
    response.json({ payments: payments.map((payment) => ({ id: payment._id.toString(), orderId: payment.orderId.toString(), transactionId: payment.transactionId, amount: payment.amount, method: payment.method, status: payment.status, createdAt: payment.createdAt })) });
  } catch (error) { next(error); }
});

paymentRoutes.get("/:paymentId/receipt", authenticate, authorizeRole("user", "seller", "admin"), async (request, response, next) => {
  try {
    const paymentId = validObjectId(request.params.paymentId);
    if (!paymentId) { response.status(404).json({ error: "Receipt not found." }); return; }
    const db = getMongoDatabase();
    const payment = await db.collection("payments").findOne({ _id: paymentId, status: "paid" });
    if (!payment) { response.status(404).json({ error: "Paid receipt not found." }); return; }
    const order = await db.collection("orders").findOne({ _id: payment.orderId });
    if (!order || (request.authUser!.role !== "admin" && !order.buyerId.equals(request.authUser!._id))) {
      response.status(404).json({ error: "Receipt not found." }); return;
    }
    response.set({ "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename="receipt-${payment.transactionId}.txt"`, "Cache-Control": "private, no-store" })
      .send(["Bechedaw.com payment receipt", `Order: ${order._id}`, `Transaction: ${payment.transactionId}`, `Amount: ${payment.amount} ${currency}`, `Method: ${payment.method}`, `Status: ${payment.status}`, `Paid at: ${payment.createdAt.toISOString()}`].join("\n"));
  } catch (error) { next(error); }
});

export { verifyAndRecord };
