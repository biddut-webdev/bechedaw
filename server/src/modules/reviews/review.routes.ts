import { Router } from "express";
import { ObjectId, type Document } from "mongodb";
import { getMongoDatabase } from "../../config/mongodb.ts";
import { authenticate } from "../../middleware/authenticate.ts";
import { authorizeRole } from "../../middleware/authorizeRole.ts";

export const reviewRoutes = Router();
const buyerAccess = [authenticate, authorizeRole("user", "seller")];

function reviewView(review: Document) {
  return {
    id: review._id.toString(), orderId: review.orderId.toString(), rating: review.rating,
    comment: review.comment, createdAt: review.createdAt,
  };
}

reviewRoutes.get("/mine", ...buyerAccess, async (request, response, next) => {
  try {
    const db = getMongoDatabase();
    const reviews = await db.collection("reviews").find({ reviewerId: request.authUser!._id }).sort({ createdAt: -1 }).toArray();
    const listingIds = [...new Set(reviews.map((review) => review.listingId?.toString()).filter(Boolean))].map((id) => new ObjectId(id));
    const sellerIds = [...new Set(reviews.map((review) => review.sellerId?.toString()).filter(Boolean))].map((id) => new ObjectId(id));
    const [listings, sellers] = await Promise.all([
      listingIds.length ? db.collection("listings").find({ _id: { $in: listingIds } }, { projection: { title: 1 } }).toArray() : [],
      sellerIds.length ? db.collection("users").find({ _id: { $in: sellerIds } }, { projection: { name: 1, businessName: 1 } }).toArray() : [],
    ]);
    const listingTitles = new Map(listings.map((listing) => [listing._id.toString(), listing.title]));
    const sellerNames = new Map(sellers.map((seller) => [seller._id.toString(), seller.businessName || seller.name]));
    response.json({
      reviews: reviews.map((review) => ({
        ...reviewView(review), sellerId: review.sellerId.toString(), listingId: review.listingId.toString(),
        listingTitle: listingTitles.get(review.listingId.toString()) ?? "Listing removed",
        sellerName: sellerNames.get(review.sellerId.toString()) ?? "Seller unavailable",
      })),
    });
  } catch (error) { next(error); }
});

reviewRoutes.post("/", ...buyerAccess, async (request, response, next) => {
  try {
    const orderId = typeof request.body?.orderId === "string" && ObjectId.isValid(request.body.orderId) ? new ObjectId(request.body.orderId) : undefined;
    if (!orderId) { response.status(400).json({ error: "A valid orderId is required." }); return; }
    const rating = request.body?.rating;
    if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      response.status(400).json({ error: "Rating must be a whole number from 1 to 5." }); return;
    }
    const comment = typeof request.body?.comment === "string" ? request.body.comment.trim() : "";
    if (!comment) { response.status(400).json({ error: "Review comment is required." }); return; }
    if (comment.length > 1000) { response.status(400).json({ error: "Review comment must be 1000 characters or fewer." }); return; }
    const db = getMongoDatabase();
    const order = await db.collection("orders").findOne({ _id: orderId, buyerId: request.authUser!._id });
    if (!order) { response.status(404).json({ error: "Order not found." }); return; }
    if (order.status !== "delivered") { response.status(409).json({ error: "Only delivered orders can be reviewed." }); return; }
    if (order.paymentStatus !== "paid") { response.status(409).json({ error: "Only paid, delivered orders can be reviewed." }); return; }
    if (await db.collection("reviews").findOne({ orderId })) {
      response.status(409).json({ error: "This order has already been reviewed." }); return;
    }
    const review = {
      _id: new ObjectId(), orderId, reviewerId: request.authUser!._id, sellerId: order.sellerId,
      listingId: order.listingId, rating, comment, createdAt: new Date(),
    };
    try {
      await db.collection("reviews").insertOne(review);
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && (error as { code?: unknown }).code === 11000) {
        response.status(409).json({ error: "This order has already been reviewed." }); return;
      }
      throw error;
    }
    response.status(201).json({ review: reviewView(review) });
  } catch (error) { next(error); }
});
