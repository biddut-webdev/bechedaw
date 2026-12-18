import { randomBytes } from "node:crypto";
import { Router } from "express";
import { ObjectId, type Document } from "mongodb";
import { createMongoClient, getMongoDatabase } from "../../config/mongodb.ts";
import { authenticate } from "../../middleware/authenticate.ts";
import { authorizeRole } from "../../middleware/authorizeRole.ts";

export const paymentRoutes = Router();

const ssConfig = () => {
  const storeId = process.env.SSLCOMMERZ_STORE_ID;
  const storePassword = process.env.SSLCOMMERZ_STORE_PASSWORD;
  const apiOrigin = process.env.API_PUBLIC_URL;
  const clientOrigin = process.env.CLIENT_ORIGIN;
  if (!storeId || !storePassword || !apiOrigin || !clientOrigin) throw new Error("SSLCommerz credentials and public callback origins are not configured.");
  const live = process.env.SSLCOMMERZ_IS_LIVE === "true";
  return {
    storeId,
    storePassword,
    apiOrigin: apiOrigin.replace(/\/$/, ""),
    clientOrigin: clientOrigin.replace(/\/$/, ""),
    gatewayOrigin: live ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com",
  };
};

function safeGatewayResponse(): Record<string, string> { return { verification: "verified" }; }
function amountInMinorUnits(amount: number): number { return Math.round(amount * 100); }
function sameAmount(first: unknown, second: number): boolean {
  const value = typeof first === "number" ? first : typeof first === "string" ? Number(first) : Number.NaN;
  return Number.isFinite(value) && amountInMinorUnits(value) === amountInMinorUnits(second);
}
function validObjectId(value: unknown): ObjectId | undefined {
  return typeof value === "string" && ObjectId.isValid(value) ? new ObjectId(value) : undefined;
}

async function returnToClient(orderId: string, result: string, response: import("express").Response) {
  const clientOrigin = process.env.CLIENT_ORIGIN?.replace(/\/$/, "") ?? "";
  response.redirect(303, `${clientOrigin}/dashboard/user/orders/${encodeURIComponent(orderId)}?payment=${encodeURIComponent(result)}`);
}

async function setFailed(transactionId: string): Promise<string | undefined> {
  const db = getMongoDatabase();
  const payment = await db.collection("payments").findOneAndUpdate(
    { transactionId, status: "pending" }, { $set: { status: "failed", gatewayResponse: { verification: "gateway-failed" } } }, { returnDocument: "after" },
  );
  if (!payment) {
    const existing = await db.collection("payments").findOne({ transactionId });
    return existing?.orderId?.toString();
  }
  await db.collection("orders").updateOne(
    { _id: payment.orderId, status: "pending", paymentStatus: "unpaid" },
    { $set: { paymentStatus: "failed", updatedAt: new Date() } },
  );
  return payment.orderId.toString();
}

type GatewayLookup =
  | { state: "paid"; valId: string }
  | { state: "failed" }
  | { state: "pending" }
  | { state: "unavailable" };

const paidGatewayStatuses = new Set(["VALID", "VALIDATED"]);
const terminalFailedGatewayStatuses = new Set(["FAILED", "CANCELLED", "UNATTEMPTED", "EXPIRED"]);

async function lookupTransaction(transactionId: string): Promise<GatewayLookup> {
  const config = ssConfig();
  const url = new URL("/validator/api/merchantTransIDvalidationAPI.php", config.gatewayOrigin);
  url.searchParams.set("tran_id", transactionId);
  url.searchParams.set("store_id", config.storeId);
  url.searchParams.set("store_passwd", config.storePassword);
  url.searchParams.set("format", "json");
  let payload: Record<string, unknown>;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) return { state: "unavailable" };
    payload = await response.json() as Record<string, unknown>;
  } catch {
    return { state: "unavailable" };
  }
  const rows = Array.isArray(payload.element) ? payload.element : [];
  const row = rows.find((entry) => entry && typeof entry === "object" && (entry as Record<string, unknown>).tran_id === transactionId) as Record<string, unknown> | undefined;
  if (!row) return { state: "unavailable" };
  const status = String(row.status ?? "").toUpperCase();
  if (paidGatewayStatuses.has(status)) {
    return typeof row.val_id === "string" && row.val_id ? { state: "paid", valId: row.val_id } : { state: "unavailable" };
  }
  if (terminalFailedGatewayStatuses.has(status)) return { state: "failed" };
  return { state: "pending" };
}

async function verifyAndRecord(transactionId: string, validationId: string): Promise<{ orderId: string; success: boolean }> {
  const db = getMongoDatabase();
  const payment = await db.collection("payments").findOne({ transactionId });
  if (!payment) return { orderId: "", success: false };
  if (payment.status === "paid") {
    const order = await db.collection("orders").findOne({ _id: payment.orderId });
    return { orderId: payment.orderId.toString(), success: order?.paymentStatus === "paid" };
  }

  const config = ssConfig();
  const validationUrl = new URL("/validator/api/validationserverAPI.php", config.gatewayOrigin);
  validationUrl.searchParams.set("val_id", validationId);
  validationUrl.searchParams.set("store_id", config.storeId);
  validationUrl.searchParams.set("store_passwd", config.storePassword);
  validationUrl.searchParams.set("format", "json");
  const validationResponse = await fetch(validationUrl, { signal: AbortSignal.timeout(15_000) });
  if (!validationResponse.ok) return { orderId: payment.orderId.toString(), success: false };
  const verified = await validationResponse.json() as Record<string, unknown>;
  const isValid = (verified.status === "VALID" || verified.status === "VALIDATED")
    && verified.val_id === validationId
    && verified.tran_id === transactionId
    && String(verified.currency ?? "").toUpperCase() === "BDT";
  if (!isValid) return { orderId: payment.orderId.toString(), success: false };

  const order = await db.collection("orders").findOne({ _id: payment.orderId });
  if (!order || order.status === "cancelled" || !sameAmount(verified.amount, order.amount) || !sameAmount(payment.amount, order.amount)) {
    return { orderId: payment.orderId.toString(), success: false };
  }

  const session = createMongoClient().startSession();
  try {
    let applied = false;
    await session.withTransaction(async () => {
      const freshOrder = await db.collection("orders").findOne({ _id: payment.orderId }, { session });
      const freshPayment = await db.collection("payments").findOne({ _id: payment._id }, { session });
      if (!freshOrder || !freshPayment || freshPayment.status === "paid" || freshOrder.status === "cancelled") return;
      if (!sameAmount(verified.amount, freshOrder.amount) || !sameAmount(freshPayment.amount, freshOrder.amount)) return;
      const alreadyPaid = await db.collection("payments").findOne({ orderId: payment.orderId, status: "paid" }, { session });
      if (alreadyPaid && !alreadyPaid._id.equals(freshPayment._id)) return;
      const updatedOrder = await db.collection("orders").updateOne(
        { _id: payment.orderId, status: "pending", paymentStatus: { $in: ["unpaid", "failed"] }, amount: freshOrder.amount },
        { $set: { status: "confirmed", paymentStatus: "paid", updatedAt: new Date() } }, { session },
      );
      if (updatedOrder.modifiedCount !== 1) return;
      const updatedPayment = await db.collection("payments").updateOne(
        { _id: freshPayment._id, status: { $in: ["pending", "failed"] } },
        { $set: { status: "paid", gatewayResponse: safeGatewayResponse() } }, { session },
      );
      if (updatedPayment.modifiedCount !== 1) throw new Error("Payment status changed during verification.");
      applied = true;
    });
    if (!applied) {
      const fresh = await db.collection("payments").findOne({ _id: payment._id });
      const freshOrder = await db.collection("orders").findOne({ _id: payment.orderId });
      return { orderId: payment.orderId.toString(), success: fresh?.status === "paid" && freshOrder?.paymentStatus === "paid" };
    }
    return { orderId: payment.orderId.toString(), success: true };
  } finally { await session.endSession(); }
}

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
    if (typeof order.amount !== "number" || !Number.isFinite(order.amount) || order.amount < 0) {
      response.status(409).json({ error: "Order amount is invalid." }); return;
    }
    const [listing, seller] = await Promise.all([
      db.collection("listings").findOne({ _id: order.listingId, sellerId: order.sellerId, status: "approved" }, { projection: { _id: 1, categoryId: 1 } }),
      db.collection("users").findOne({ _id: order.sellerId, role: "seller", sellerStatus: "approved", isBanned: { $ne: true } }, { projection: { _id: 1 } }),
    ]);
    if (!listing || !seller || !await db.collection("categories").findOne({ _id: listing.categoryId, isActive: true }, { projection: { _id: 1 } })) {
      response.status(409).json({ error: "The listing is no longer valid for payment." }); return;
    }
    const existingPending = await db.collection("payments").findOne({ orderId, status: "pending" });
    if (existingPending) { response.status(409).json({ error: "A payment attempt is already pending for this order." }); return; }
    const config = ssConfig();
    const transactionId = `BD${randomBytes(16).toString("hex")}`;
    const payment = {
      _id: new ObjectId(), orderId, transactionId, amount: order.amount,
      method: "SSLCommerz", status: "pending", gatewayResponse: {}, createdAt: new Date(),
    };
    try {
      await db.collection("payments").insertOne(payment);
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && (error as { code?: unknown }).code === 11000) {
        response.status(409).json({ error: "A payment attempt is already pending for this order." });
        return;
      }
      throw error;
    }

    const address = order.shippingAddress as Record<string, string>;
    const buyer = request.authUser!;
    const form = new URLSearchParams({
      store_id: config.storeId,
      store_passwd: config.storePassword,
      total_amount: String(order.amount),
      currency: "BDT",
      tran_id: transactionId,
      success_url: `${config.apiOrigin}/api/payments/sslcommerz/success`,
      fail_url: `${config.apiOrigin}/api/payments/sslcommerz/fail`,
      cancel_url: `${config.apiOrigin}/api/payments/sslcommerz/cancel`,
      ipn_url: `${config.apiOrigin}/api/payments/sslcommerz/success`,
      cus_name: address.name,
      cus_email: buyer.email,
      cus_add1: address.address,
      cus_city: address.city,
      cus_postcode: address.postalCode,
      cus_country: address.country,
      cus_phone: address.phone,
      shipping_method: "YES",
      product_name: "Marketplace order",
      product_category: "General",
      product_profile: "general",
      ship_name: address.name,
      ship_add1: address.address,
      ship_city: address.city,
      ship_postcode: address.postalCode,
      ship_country: address.country,
    });
    let gatewayResponse: Record<string, unknown>;
    try {
      const gateway = await fetch(new URL("/gwprocess/v4/api.php", config.gatewayOrigin), {
        method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form,
        signal: AbortSignal.timeout(15_000),
      });
      if (!gateway.ok) throw new Error("SSLCommerz session creation failed.");
      gatewayResponse = await gateway.json() as Record<string, unknown>;
    } catch {
      await db.collection("payments").updateOne({ _id: payment._id, status: "pending" }, { $set: { status: "failed", gatewayResponse: { verification: "session-creation-failed" } } });
      await db.collection("orders").updateOne({ _id: orderId, buyerId: buyer._id, paymentStatus: "unpaid", status: "pending" }, { $set: { paymentStatus: "failed", updatedAt: new Date() } });
      response.status(502).json({ error: "The payment gateway could not start checkout." }); return;
    }
    const gatewayPage = gatewayResponse.GatewayPageURL;
    const allowedGatewayHosts = config.gatewayOrigin.includes("sandbox") ? ["sandbox.sslcommerz.com"] : ["securepay.sslcommerz.com"];
    let gatewayUrl: URL | undefined;
    if (typeof gatewayPage === "string") {
      try { gatewayUrl = new URL(gatewayPage); } catch { gatewayUrl = undefined; }
    }
    if (gatewayResponse.status !== "SUCCESS" || !gatewayUrl || gatewayUrl.protocol !== "https:" || !allowedGatewayHosts.includes(gatewayUrl.hostname)) {
      await db.collection("payments").updateOne({ _id: payment._id, status: "pending" }, { $set: { status: "failed", gatewayResponse: { verification: "session-creation-failed" } } });
      await db.collection("orders").updateOne({ _id: orderId, buyerId: buyer._id, paymentStatus: "unpaid", status: "pending" }, { $set: { paymentStatus: "failed", updatedAt: new Date() } });
      response.status(502).json({ error: "The payment gateway did not return a valid checkout URL." }); return;
    }
    response.status(201).json({ payment: { id: payment._id.toString(), transactionId, amount: payment.amount, method: payment.method, status: payment.status }, paymentUrl: gatewayUrl.toString() });
  } catch (error) {
    if (error instanceof Error && error.message.includes("not configured")) { response.status(503).json({ error: "Online payments are not configured." }); return; }
    next(error);
  }
});

async function gatewaySuccess(request: import("express").Request, response: import("express").Response) {
  const transactionId = typeof request.body?.tran_id === "string" ? request.body.tran_id : "";
  const validationId = typeof request.body?.val_id === "string" ? request.body.val_id : "";
  if (!transactionId || !validationId) { response.status(400).send("Invalid payment callback."); return; }
  const result = await verifyAndRecord(transactionId, validationId);
  if (!result.orderId) { response.status(404).send("Payment not found."); return; }
  await returnToClient(result.orderId, result.success ? "success" : "verification-failed", response);
}

paymentRoutes.post("/sslcommerz/success", async (request, response, next) => {
  try { await gatewaySuccess(request, response); }
  catch (error) { next(error); }
});

for (const outcome of ["fail", "cancel"] as const) {
  paymentRoutes.post(`/sslcommerz/${outcome}`, async (request, response, next) => {
    try {
      const transactionId = typeof request.body?.tran_id === "string" ? request.body.tran_id : "";
      const payment = transactionId ? await getMongoDatabase().collection("payments").findOne({ transactionId }) : null;
      if (!payment) { response.status(404).send("Payment not found."); return; }
      if (payment.status === "paid") {
        await returnToClient(payment.orderId.toString(), "success", response);
        return;
      }
      const lookup = await lookupTransaction(transactionId);
      if (lookup.state === "unavailable") { response.status(502).send("Payment status could not be verified with the gateway."); return; }
      if (lookup.state === "paid") {
        const verified = await verifyAndRecord(transactionId, lookup.valId);
        await returnToClient(verified.orderId || payment.orderId.toString(), verified.success ? "success" : "verification-failed", response);
        return;
      }
      if (lookup.state === "pending") {
        await returnToClient(payment.orderId.toString(), "verification-pending", response);
        return;
      }
      const orderId = await setFailed(transactionId);
      await returnToClient(orderId ?? payment.orderId.toString(), outcome, response);
    } catch (error) { next(error); }
  });
}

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
      .send(["Bechedaw.com payment receipt", `Order: ${order._id}`, `Transaction: ${payment.transactionId}`, `Amount: ${payment.amount} BDT`, `Method: ${payment.method}`, `Status: ${payment.status}`, `Paid at: ${payment.createdAt.toISOString()}`].join("\n"));
  } catch (error) { next(error); }
});

export { verifyAndRecord };
