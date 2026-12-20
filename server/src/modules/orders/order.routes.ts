import { Router, type RequestHandler } from "express";
import { ObjectId, type Document } from "mongodb";
import { createMongoClient, getMongoDatabase } from "../../config/mongodb.ts";
import { authenticate } from "../../middleware/authenticate.ts";
import { authorizeRole, requireApprovedSeller } from "../../middleware/authorizeRole.ts";

export const orderRoutes = Router();
export const sellerOrderRoutes = Router();
const buyerAccess = [authenticate, authorizeRole("user", "seller")];
const sellerAccess = [authenticate, authorizeRole("seller"), requireApprovedSeller];

function objectId(value: unknown): ObjectId | undefined {
  return typeof value === "string" && ObjectId.isValid(value) ? new ObjectId(value) : undefined;
}

function addressIsValid(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const address = value as Record<string, unknown>;
  return ["name", "phone", "address", "city", "postalCode", "country"].every(
    (field) => typeof address[field] === "string" && (address[field] as string).trim().length > 0,
  );
}

async function orderView(order: Document) {
  const db = getMongoDatabase();
  const [listing, buyer, seller, payments, review] = await Promise.all([
    db.collection("listings").findOne({ _id: order.listingId }),
    db.collection("users").findOne({ _id: order.buyerId }, { projection: { name: 1, email: 1, profileImage: 1 } }),
    db.collection("users").findOne({ _id: order.sellerId }, { projection: { name: 1, email: 1, profileImage: 1, businessName: 1 } }),
    db.collection("payments").find({ orderId: order._id }, { projection: { transactionId: 1, amount: 1, method: 1, status: 1, createdAt: 1 } }).sort({ createdAt: -1 }).toArray(),
    db.collection("reviews").findOne({ orderId: order._id }),
  ]);
  return {
    id: order._id.toString(), buyerId: order.buyerId.toString(), sellerId: order.sellerId.toString(),
    listingId: order.listingId.toString(), amount: order.amount, status: order.status,
    paymentStatus: order.paymentStatus, shippingAddress: order.shippingAddress,
    createdAt: order.createdAt, updatedAt: order.updatedAt,
    listing: listing ? { id: listing._id.toString(), title: listing.title, description: listing.description, images: listing.images, price: listing.price, condition: listing.condition, location: listing.location } : null,
    buyer: buyer ? { id: buyer._id.toString(), name: buyer.name, email: buyer.email } : null,
    seller: seller ? { id: seller._id.toString(), name: seller.name, email: seller.email, businessName: seller.businessName } : null,
    payments: payments.map((payment) => ({ id: payment._id.toString(), transactionId: payment.transactionId, amount: payment.amount, method: payment.method, status: payment.status, createdAt: payment.createdAt })),
    review: review ? { id: review._id.toString(), rating: review.rating, comment: review.comment, createdAt: review.createdAt } : null,
    refundRequests: Array.isArray(order.refundRequests) ? order.refundRequests.map((refund: Document) => ({
      id: refund.id, status: refund.status, requestedAt: refund.requestedAt, reviewedAt: refund.reviewedAt,
    })) : [],
  };
}

orderRoutes.get("/", ...buyerAccess, async (request, response, next) => {
  try {
    const orders = await getMongoDatabase().collection("orders").find({ buyerId: request.authUser!._id }).sort({ createdAt: -1 }).toArray();
    response.json({ orders: await Promise.all(orders.map(orderView)) });
  } catch (error) { next(error); }
});

orderRoutes.post("/", ...buyerAccess, async (request, response, next) => {
  try {
    const listingId = objectId(request.body?.listingId);
    if (!listingId) { response.status(400).json({ error: "A valid listingId is required." }); return; }
    if (!addressIsValid(request.body?.shippingAddress)) {
      response.status(400).json({ error: "Confirm the complete shipping address." }); return;
    }
    const db = getMongoDatabase();
    const listing = await db.collection("listings").findOne({ _id: listingId });
    if (!listing || !(listing.sellerId instanceof ObjectId) || listing.sellerId.equals(request.authUser!._id)) {
      response.status(404).json({ error: "This listing is not available for purchase." }); return;
    }
    if (listing.status === "sold") {
      response.status(409).json({ error: "This listing has already been sold." }); return;
    }
    if (listing.status !== "approved") {
      response.status(404).json({ error: "This listing is not available for purchase." }); return;
    }
    const alreadySold = await db.collection("orders").findOne({ listingId, paymentStatus: "paid" }, { projection: { _id: 1 } });
    if (alreadySold) {
      response.status(409).json({ error: "This listing has already been sold." }); return;
    }
    const category = await db.collection("categories").findOne({ _id: listing.categoryId, isActive: true }, { projection: { _id: 1 } });
    if (!category) { response.status(404).json({ error: "This listing is not available for purchase." }); return; }
    const seller = await db.collection("users").findOne({ _id: listing.sellerId, role: "seller", sellerStatus: "approved", isBanned: { $ne: true } }, { projection: { _id: 1 } });
    if (!seller) { response.status(404).json({ error: "This listing is not available for purchase." }); return; }
    const now = new Date();
    const order = {
      _id: new ObjectId(), buyerId: request.authUser!._id, sellerId: listing.sellerId,
      listingId, amount: listing.price, status: "pending", paymentStatus: "unpaid",
      shippingAddress: request.body.shippingAddress, createdAt: now, updatedAt: now,
    };
    await db.collection("orders").insertOne(order);
    response.status(201).json({ order: await orderView(order) });
  } catch (error) { next(error); }
});

orderRoutes.post("/:orderId/cancel", ...buyerAccess, async (request, response, next) => {
  const orderId = objectId(request.params.orderId);
  if (!orderId) { response.status(404).json({ error: "Order not found." }); return; }
  const session = createMongoClient().startSession();
  try {
    let updatedOrder: Document | null = null;
    let reason: "missing" | "paid" | "not-cancellable" | "payment-pending" | undefined;
    await session.withTransaction(async () => {
      const db = getMongoDatabase();
      const order = await db.collection("orders").findOne(
        { _id: orderId, buyerId: request.authUser!._id }, { session },
      );
      if (!order) { reason = "missing"; return; }
      if (order.paymentStatus === "paid" || order.paymentStatus === "refunded") { reason = "paid"; return; }
      if (order.status !== "pending" || !["unpaid", "failed"].includes(order.paymentStatus)) {
        reason = "not-cancellable"; return;
      }
      if (await db.collection("payments").findOne({ orderId, status: "pending" }, { session, projection: { _id: 1 } })) {
        reason = "payment-pending"; return;
      }
      const result = await db.collection("orders").findOneAndUpdate(
        { _id: orderId, buyerId: request.authUser!._id, status: "pending", paymentStatus: { $in: ["unpaid", "failed"] } },
        { $set: { status: "cancelled", updatedAt: new Date() } },
        { session, returnDocument: "after" },
      );
      if (!result) { reason = "not-cancellable"; return; }
      updatedOrder = result;
    });
    if (!updatedOrder) {
      const messages = {
        missing: [404, "Order not found."],
        paid: [409, "Paid orders must use the refund request workflow."],
        "not-cancellable": [409, "Only unpaid pending orders can be cancelled."],
        "payment-pending": [409, "Cancel the pending Stripe checkout attempt before cancelling this order."],
      } as const;
      const [status, error] = messages[reason ?? "not-cancellable"];
      response.status(status).json({ error });
      return;
    }
    response.json({ order: await orderView(updatedOrder) });
  } catch (error) { next(error); }
  finally { await session.endSession(); }
});

orderRoutes.get("/:orderId", ...buyerAccess, async (request, response, next) => {
  try {
    const orderId = objectId(request.params.orderId);
    if (!orderId) { response.status(404).json({ error: "Order not found." }); return; }
    const order = await getMongoDatabase().collection("orders").findOne({ _id: orderId, buyerId: request.authUser!._id });
    if (!order) { response.status(404).json({ error: "Order not found." }); return; }
    response.json({ order: await orderView(order) });
  } catch (error) { next(error); }
});

orderRoutes.patch("/:orderId/shipped", ...sellerAccess, async (request, response, next) => {
  try {
    const orderId = objectId(request.params.orderId);
    if (!orderId) { response.status(404).json({ error: "Order not found." }); return; }
    const result = await getMongoDatabase().collection("orders").findOneAndUpdate(
      { _id: orderId, sellerId: request.authUser!._id, status: "confirmed", paymentStatus: "paid" },
      { $set: { status: "shipped", updatedAt: new Date() } }, { returnDocument: "after" },
    );
    if (!result) { response.status(409).json({ error: "Only a paid, confirmed order received by this seller can be marked shipped." }); return; }
    response.json({ order: await orderView(result) });
  } catch (error) { next(error); }
});

orderRoutes.patch("/:orderId/delivered", ...buyerAccess, async (request, response, next) => {
  try {
    const orderId = objectId(request.params.orderId);
    if (!orderId) { response.status(404).json({ error: "Order not found." }); return; }
    const result = await getMongoDatabase().collection("orders").findOneAndUpdate(
      { _id: orderId, buyerId: request.authUser!._id, status: "shipped", paymentStatus: "paid" },
      { $set: { status: "delivered", updatedAt: new Date() } }, { returnDocument: "after" },
    );
    if (!result) { response.status(409).json({ error: "Only a shipped, paid order placed by you can be marked delivered." }); return; }
    response.json({ order: await orderView(result) });
  } catch (error) { next(error); }
});

const sellerSalesHandler: RequestHandler = async (request, response, next) => {
  try {
    const orders = await getMongoDatabase().collection("orders").find({ sellerId: request.authUser!._id }).sort({ createdAt: -1 }).toArray();
    const rows = await Promise.all(orders.map(async (order) => {
      const [buyer, listing, payments] = await Promise.all([
        getMongoDatabase().collection("users").findOne({ _id: order.buyerId }, { projection: { name: 1, email: 1 } }),
        getMongoDatabase().collection("listings").findOne({ _id: order.listingId }, { projection: { title: 1 } }),
        getMongoDatabase().collection("payments").find({ orderId: order._id }, { projection: { id: 1, transactionId: 1, amount: 1, method: 1, status: 1, createdAt: 1 } }).toArray(),
      ]);
      return { id: order._id.toString(), listingId: order.listingId.toString(), listingTitle: listing?.title ?? "Listing removed", buyer: buyer ? { name: buyer.name, email: buyer.email } : null, amount: order.amount, paymentStatus: order.paymentStatus, status: order.status, createdAt: order.createdAt, payments: payments.map((payment) => ({ id: payment._id.toString(), transactionId: payment.transactionId, amount: payment.amount, method: payment.method, status: payment.status, createdAt: payment.createdAt })) };
    }));
    response.json({ orders: rows });
  } catch (error) { next(error); }
};

orderRoutes.get("/seller/sales", ...sellerAccess, sellerSalesHandler);
sellerOrderRoutes.get("/orders", ...sellerAccess, sellerSalesHandler);
