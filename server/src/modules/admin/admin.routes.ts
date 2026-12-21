import { Router } from "express";
import { ObjectId, type Sort } from "mongodb";
import { getMongoDatabase, createMongoClient } from "../../config/mongodb.ts";
import { authenticate } from "../../middleware/authenticate.ts";
import { authorizeRole } from "../../middleware/authorizeRole.ts";
import { removeListingImages } from "../listings/imageStorage.ts";
import type { AuthenticatedBusinessUser } from "../../types/express.ts";

export const adminRoutes = Router();
adminRoutes.use(authenticate, authorizeRole("admin"));

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function adminUser(user: AuthenticatedBusinessUser) {
  return {
    id: user._id.toHexString(),
    name: user.name,
    email: user.email,
    profileImage: user.profileImage,
    role: user.role,
    sellerStatus: user.sellerStatus,
    identityVerificationStatus: user.identityVerificationStatus ?? "unverified",
    isBanned: user.isBanned,
    businessName: user.businessName,
    businessDescription: user.businessDescription,
    createdAt: user.createdAt,
  };
}

function validId(value: unknown): ObjectId | undefined {
  return typeof value === "string" && ObjectId.isValid(value) ? new ObjectId(value) : undefined;
}

adminRoutes.get("/users", async (request, response, next) => {
  try {
    const filter: Record<string, unknown> = { role: "user" };
    if (typeof request.query.q === "string" && request.query.q.trim()) {
      const expression = new RegExp(escapeRegex(request.query.q.trim().slice(0, 100)), "i");
      filter.$or = [{ name: expression }, { email: expression }];
    }
    const users = await getMongoDatabase().collection<AuthenticatedBusinessUser>("users")
      .find(filter).sort({ createdAt: -1 }).limit(100).toArray();
    response.json({ users: users.map(adminUser) });
  } catch (error) {
    next(error);
  }
});

adminRoutes.get("/users/:userId", async (request, response, next) => {
  try {
    const userId = validId(request.params.userId);
    if (!userId) {
      response.status(404).json({ error: "User not found." });
      return;
    }
    const db = getMongoDatabase();
    const user = await db.collection<AuthenticatedBusinessUser>("users").findOne({ _id: userId, role: "user" });
    if (!user) {
      response.status(404).json({ error: "User not found." });
      return;
    }
    const orders = await db.collection("orders").find({ buyerId: userId }).sort({ createdAt: -1 }).toArray();
    response.json({
      user: adminUser(user),
      orders: orders.map((order) => ({
        id: order._id.toString(),
        listingId: order.listingId?.toString(),
        sellerId: order.sellerId?.toString(),
        amount: order.amount,
        status: order.status,
        paymentStatus: order.paymentStatus,
        createdAt: order.createdAt,
      })),
    });
  } catch (error) {
    next(error);
  }
});

adminRoutes.patch("/users/:userId/ban", async (request, response, next) => {
  try {
    const userId = validId(request.params.userId);
    const isBanned = request.body?.isBanned;
    if (!userId) {
      response.status(404).json({ error: "User not found." });
      return;
    }
    if (typeof isBanned !== "boolean") {
      response.status(400).json({ error: "isBanned must be a boolean." });
      return;
    }

    const result = await getMongoDatabase().collection<AuthenticatedBusinessUser>("users")
      .findOneAndUpdate(
        { _id: userId, role: "user" },
        { $set: { isBanned, updatedAt: new Date() } },
        { returnDocument: "after" },
      );
    if (!result) {
      response.status(404).json({ error: "User account not found." });
      return;
    }
    response.json({ user: adminUser(result) });
  } catch (error) {
    next(error);
  }
});

adminRoutes.get("/orders", async (request, response, next) => {
  try {
    const clauses: Record<string, unknown>[] = [];
    const q = typeof request.query.q === "string" ? request.query.q.trim().slice(0, 100) : "";
    if (q) {
      const alternatives: Record<string, unknown>[] = [];
      if (ObjectId.isValid(q)) alternatives.push({ _id: new ObjectId(q) });
      const expression = new RegExp(escapeRegex(q), "i");
      const matchingUsers = await getMongoDatabase().collection("users").find({ $or: [{ name: expression }, { email: expression }] }, { projection: { _id: 1 } }).toArray();
      const matchingIds = matchingUsers.map((user) => user._id);
      if (matchingIds.length) alternatives.push({ buyerId: { $in: matchingIds } }, { sellerId: { $in: matchingIds } });
      clauses.push(alternatives.length ? { $or: alternatives } : { _id: { $in: [] } });
    }
    if (typeof request.query.status === "string") {
      if (!["pending", "confirmed", "shipped", "delivered", "cancelled", "refunded"].includes(request.query.status)) { response.status(400).json({ error: "Invalid order status." }); return; }
      clauses.push({ status: request.query.status });
    }
    if (typeof request.query.paymentStatus === "string") {
      if (!["unpaid", "paid", "failed", "refunded"].includes(request.query.paymentStatus)) { response.status(400).json({ error: "Invalid payment status." }); return; }
      clauses.push({ paymentStatus: request.query.paymentStatus });
    }
    const dateRange: Record<string, Date> = {};
    if (typeof request.query.from === "string") {
      const from = new Date(request.query.from);
      if (!Number.isFinite(from.getTime())) { response.status(400).json({ error: "Invalid from date." }); return; }
      dateRange.$gte = from;
    }
    if (typeof request.query.to === "string") {
      const to = new Date(request.query.to);
      if (!Number.isFinite(to.getTime())) { response.status(400).json({ error: "Invalid to date." }); return; }
      if (/^\d{4}-\d{2}-\d{2}$/.test(request.query.to)) to.setUTCHours(23, 59, 59, 999);
      dateRange.$lte = to;
    }
    if (Object.keys(dateRange).length) clauses.push({ createdAt: dateRange });
    const orders = await getMongoDatabase().collection("orders").find(clauses.length ? { $and: clauses } : {}).sort({ createdAt: -1 }).limit(500).toArray();
    const userIds = [...orders.flatMap((order) => [order.buyerId, order.sellerId])].filter((id) => id instanceof ObjectId);
    const listingIds = orders.map((order) => order.listingId).filter((id) => id instanceof ObjectId);
    const [users, listings] = await Promise.all([
      userIds.length ? getMongoDatabase().collection("users").find({ _id: { $in: userIds } }, { projection: { name: 1, email: 1 } }).toArray() : [],
      listingIds.length ? getMongoDatabase().collection("listings").find({ _id: { $in: listingIds } }, { projection: { title: 1 } }).toArray() : [],
    ]);
    const userById = new Map(users.map((user) => [user._id.toString(), user]));
    const listingById = new Map(listings.map((listing) => [listing._id.toString(), listing]));
    response.json({ orders: orders.map((order) => ({
      id: order._id.toString(), buyerId: order.buyerId.toString(), sellerId: order.sellerId.toString(),
      buyer: userById.get(order.buyerId.toString()) ? { name: userById.get(order.buyerId.toString())!.name, email: userById.get(order.buyerId.toString())!.email } : null,
      seller: userById.get(order.sellerId.toString()) ? { name: userById.get(order.sellerId.toString())!.name, email: userById.get(order.sellerId.toString())!.email } : null,
      listingTitle: listingById.get(order.listingId.toString())?.title ?? "Listing removed",
      amount: order.amount, status: order.status, paymentStatus: order.paymentStatus,
      createdAt: order.createdAt,
    })) });
  } catch (error) { next(error); }
});

adminRoutes.get("/orders/:orderId", async (request, response, next) => {
  try {
    const orderId = validId(request.params.orderId);
    if (!orderId) { response.status(404).json({ error: "Order not found." }); return; }
    const order = await getMongoDatabase().collection("orders").findOne({ _id: orderId });
    if (!order) { response.status(404).json({ error: "Order not found." }); return; }
    const [buyer, seller, listing, payments] = await Promise.all([
      getMongoDatabase().collection("users").findOne({ _id: order.buyerId }, { projection: { name: 1, email: 1 } }),
      getMongoDatabase().collection("users").findOne({ _id: order.sellerId }, { projection: { name: 1, email: 1 } }),
      getMongoDatabase().collection("listings").findOne({ _id: order.listingId }),
      getMongoDatabase().collection("payments").find({ orderId }).project({ transactionId: 1, amount: 1, method: 1, status: 1, createdAt: 1 }).sort({ createdAt: -1 }).toArray(),
    ]);
    response.json({ order: {
      id: order._id.toString(), amount: order.amount, status: order.status, paymentStatus: order.paymentStatus,
      shippingAddress: order.shippingAddress, createdAt: order.createdAt,
      refundRequests: Array.isArray(order.refundRequests) ? (order.refundRequests as Array<{
        id: string; status: string; requestedAt: Date; reviewedAt?: Date; reviewedBy?: ObjectId;
      }>).map((refund) => ({
        id: refund.id, status: refund.status, requestedAt: refund.requestedAt,
        reviewedAt: refund.reviewedAt, reviewedBy: refund.reviewedBy?.toString(),
      })) : [],
      buyer: buyer ? { id: buyer._id.toString(), name: buyer.name, email: buyer.email } : null,
      seller: seller ? { id: seller._id.toString(), name: seller.name, email: seller.email } : null,
      listing: listing ? { id: listing._id.toString(), title: listing.title, description: listing.description, price: listing.price } : null,
      payments: payments.map((payment) => ({ transactionId: payment.transactionId, amount: payment.amount, method: payment.method, status: payment.status, createdAt: payment.createdAt })),
    } });
  } catch (error) { next(error); }
});

adminRoutes.get("/transactions", async (_request, response, next) => {
  try {
    const db = getMongoDatabase();
    const [payments, revenueRows] = await Promise.all([
      db.collection("payments").find({}).sort({ createdAt: -1 }).toArray(),
      db.collection("payments").aggregate([{ $match: { status: "paid" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]).toArray(),
    ]);
    const orderIds = payments.map((payment) => payment.orderId).filter((id) => id instanceof ObjectId);
    const orders = orderIds.length ? await db.collection("orders").find({ _id: { $in: orderIds } }).toArray() : [];
    const userIds = [...orders.flatMap((order) => [order.buyerId, order.sellerId])].filter((id) => id instanceof ObjectId);
    const users = userIds.length ? await db.collection("users").find({ _id: { $in: userIds } }, { projection: { name: 1, email: 1 } }).toArray() : [];
    const orderById = new Map(orders.map((order) => [order._id.toString(), order]));
    const userById = new Map(users.map((user) => [user._id.toString(), user]));
    response.json({
      transactions: payments.map((payment) => {
        const order = orderById.get(payment.orderId.toString());
        return {
          id: payment._id.toString(), transactionId: payment.transactionId, orderId: payment.orderId.toString(),
          buyer: order && userById.get(order.buyerId.toString()) ? { name: userById.get(order.buyerId.toString())!.name, email: userById.get(order.buyerId.toString())!.email } : null,
          seller: order && userById.get(order.sellerId.toString()) ? { name: userById.get(order.sellerId.toString())!.name, email: userById.get(order.sellerId.toString())!.email } : null,
          amount: payment.amount, method: payment.method, status: payment.status, createdAt: payment.createdAt,
        };
      }),
      verifiedGrossRevenue: revenueRows[0]?.total ?? 0,
      currency: "BDT",
    });
  } catch (error) { next(error); }
});

adminRoutes.get("/sellers", async (request, response, next) => {
  try {
    const filter: Record<string, unknown> = { role: "seller" };
    const status = request.query.status;
    if (typeof status === "string") {
      if (!["pending", "approved", "rejected"].includes(status)) {
        response.status(400).json({ error: "status must be pending, approved, or rejected." });
        return;
      }
      filter.sellerStatus = status;
    }
    const sellers = await getMongoDatabase().collection<AuthenticatedBusinessUser>("users")
      .find(filter).sort({ createdAt: -1 }).limit(100).toArray();
    response.json({ sellers: sellers.map(adminUser) });
  } catch (error) {
    next(error);
  }
});

adminRoutes.get("/sellers/:sellerId", async (request, response, next) => {
  try {
    const sellerId = validId(request.params.sellerId);
    if (!sellerId) {
      response.status(404).json({ error: "Seller not found." });
      return;
    }
    const db = getMongoDatabase();
    const seller = await db.collection<AuthenticatedBusinessUser>("users")
      .findOne({ _id: sellerId, role: "seller" });
    if (!seller) {
      response.status(404).json({ error: "Seller not found." });
      return;
    }
    const [listings, sales] = await Promise.all([
      db.collection("listings").find({ sellerId }).sort({ createdAt: -1 }).toArray(),
      db.collection("orders").find({ sellerId }).sort({ createdAt: -1 }).toArray(),
    ]);
    response.json({
      seller: adminUser(seller),
      listings: listings.map((listing) => ({
        id: listing._id.toString(),
        title: listing.title,
        price: listing.price,
        status: listing.status,
        views: listing.views,
        createdAt: listing.createdAt,
      })),
      sales: sales.map((order) => ({
        id: order._id.toString(),
        listingId: order.listingId?.toString(),
        amount: order.amount,
        status: order.status,
        paymentStatus: order.paymentStatus,
        createdAt: order.createdAt,
      })),
    });
  } catch (error) {
    next(error);
  }
});

adminRoutes.patch("/sellers/:sellerId/approve", async (request, response, next) => {
  const sellerId = validId(request.params.sellerId);
  if (!sellerId) { response.status(404).json({ error: "Seller not found." }); return; }

  const session = createMongoClient().startSession();
  let approvedSeller: AuthenticatedBusinessUser | undefined;
  try {
    await session.withTransaction(async () => {
      const db = getMongoDatabase();
      const existing = await db.collection<AuthenticatedBusinessUser>("users").findOne(
        { _id: sellerId, role: "seller" }, { session },
      );
      if (!existing) throw new Error("SELLER_NOT_FOUND");
      if (existing.sellerStatus !== "pending") throw new Error("SELLER_NOT_PENDING");

      const now = new Date();
      const seller = await db.collection<AuthenticatedBusinessUser>("users").findOneAndUpdate(
        { _id: sellerId, role: "seller", sellerStatus: "pending" },
        { $set: { sellerStatus: "approved", updatedAt: now } },
        { session, returnDocument: "after" },
      );
      if (!seller) throw new Error("SELLER_NOT_PENDING");

      await db.collection("sellerApplications").updateMany(
        { userId: sellerId, status: "pending" },
        { $set: { status: "approved", reviewedBy: request.authUser!._id, reviewedAt: now } },
        { session },
      );
      approvedSeller = seller;
    });
    response.json({ seller: adminUser(approvedSeller!) });
  } catch (error) {
    if (error instanceof Error && error.message === "SELLER_NOT_FOUND") {
      response.status(404).json({ error: "Seller not found." });
      return;
    }
    if (error instanceof Error && error.message === "SELLER_NOT_PENDING") {
      response.status(409).json({ error: "Only pending seller accounts can be approved." });
      return;
    }
    next(error);
  } finally { await session.endSession(); }
});

adminRoutes.patch("/sellers/:sellerId/ban", async (request, response, next) => {
  try {
    const sellerId = validId(request.params.sellerId);
    if (!sellerId) { response.status(404).json({ error: "Seller not found." }); return; }
    if (typeof request.body?.isBanned !== "boolean") {
      response.status(400).json({ error: "isBanned must be a boolean." }); return;
    }
    const seller = await getMongoDatabase().collection<AuthenticatedBusinessUser>("users").findOneAndUpdate(
      { _id: sellerId, role: "seller" },
      { $set: { isBanned: request.body.isBanned, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!seller) { response.status(404).json({ error: "Seller not found." }); return; }
    response.json({ seller: adminUser(seller) });
  } catch (error) { next(error); }
});

adminRoutes.patch("/sellers/:sellerId/verification", async (request, response, next) => {
  try {
    const sellerId = validId(request.params.sellerId);
    if (!sellerId) { response.status(404).json({ error: "Seller not found." }); return; }
    if (request.body?.status !== "verified") {
      response.status(400).json({ error: "status must be verified." }); return;
    }
    const seller = await getMongoDatabase().collection<AuthenticatedBusinessUser>("users").findOneAndUpdate(
      { _id: sellerId, role: "seller" },
      { $set: { identityVerificationStatus: "verified", updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!seller) { response.status(404).json({ error: "Seller not found." }); return; }
    response.json({ seller: adminUser(seller) });
  } catch (error) { next(error); }
});

adminRoutes.get("/seller-applications", async (request, response, next) => {
  try {
    const filter: Record<string, unknown> = {};
    const status = request.query.status;
    if (typeof status === "string") {
      if (!["pending", "approved", "rejected"].includes(status)) {
        response.status(400).json({ error: "status must be pending, approved, or rejected." });
        return;
      }
      filter.status = status;
    } else {
      filter.status = "pending";
    }
    const applications = await getMongoDatabase().collection("sellerApplications")
      .find(filter).sort({ createdAt: -1 }).limit(100).toArray();
    const userIds = applications.map((application) => application.userId);
    const users = userIds.length
      ? await getMongoDatabase().collection<AuthenticatedBusinessUser>("users")
        .find({ _id: { $in: userIds } }).toArray()
      : [];
    const userById = new Map(users.map((user) => [user._id.toString(), user]));
    response.json({
      applications: applications.map((application) => ({
        id: application._id.toString(),
        user: userById.has(application.userId.toString()) ? adminUser(userById.get(application.userId.toString())!) : null,
        businessName: application.businessName,
        businessDescription: application.businessDescription,
        status: application.status,
        createdAt: application.createdAt,
        reviewedAt: application.reviewedAt,
        documentAvailable: Boolean(application.nidOrDocument),
      })),
    });
  } catch (error) {
    next(error);
  }
});

adminRoutes.get("/categories", async (_request, response, next) => {
  try {
    const categories = await getMongoDatabase().collection("categories").find({}).sort({ name: 1 }).toArray();
    response.json({ categories: categories.map((category) => ({
      id: category._id.toString(), name: category.name, description: category.description,
      image: category.image, isActive: category.isActive,
    })) });
  } catch (error) { next(error); }
});

function validateCategoryBody(body: Record<string, unknown>): { error?: string; value?: { name: string; description: string; image: string; isActive: boolean } } {
  const { name, description, image, isActive } = body;
  if (typeof name !== "string" || !name.trim() || name.trim().length > 120) return { error: "Category name is required and must be 120 characters or fewer." };
  if (typeof description !== "string" || description.trim().length > 1000) return { error: "Category description must be 1,000 characters or fewer." };
  if (typeof image !== "string" || !image.trim() || image.trim().length > 2048) return { error: "Category image is required and must be a valid URL or path." };
  if (typeof isActive !== "boolean") return { error: "Choose whether the category is active." };
  return { value: { name: name.trim(), description: description.trim(), image: image.trim(), isActive } };
}

adminRoutes.post("/categories", async (request, response, next) => {
  try {
    const validation = validateCategoryBody(request.body ?? {});
    if (!validation.value) { response.status(400).json({ error: validation.error }); return; }
    const { name, description, image, isActive } = validation.value;
    const category = { _id: new ObjectId(), name, description, image, isActive, createdAt: new Date() };
    await getMongoDatabase().collection("categories").insertOne(category);
    response.status(201).json({ category: { id: category._id.toString(), name: category.name, description, image, isActive } });
  } catch (error) { next(error); }
});

adminRoutes.patch("/categories/:categoryId", async (request, response, next) => {
  try {
    const categoryId = validId(request.params.categoryId);
    if (!categoryId) { response.status(404).json({ error: "Category not found." }); return; }
    const validation = validateCategoryBody(request.body ?? {});
    if (!validation.value) { response.status(400).json({ error: validation.error }); return; }
    const { name, description, image, isActive } = validation.value;
    const result = await getMongoDatabase().collection("categories").findOneAndUpdate(
      { _id: categoryId }, { $set: { name, description, image, isActive } }, { returnDocument: "after" },
    );
    if (!result) { response.status(404).json({ error: "Category not found." }); return; }
    response.json({ category: { id: result._id.toString(), name: result.name, description: result.description, image: result.image, isActive: result.isActive } });
  } catch (error) { next(error); }
});

adminRoutes.delete("/categories/:categoryId", async (request, response, next) => {
  try {
    const categoryId = validId(request.params.categoryId);
    if (!categoryId) { response.status(404).json({ error: "Category not found." }); return; }
    const db = getMongoDatabase();
    const referenced = await db.collection("listings").findOne({ categoryId }, { projection: { _id: 1 } });
    if (referenced) { response.status(409).json({ error: "A category with attached listings cannot be deleted." }); return; }
    const result = await db.collection("categories").deleteOne({ _id: categoryId });
    if (!result.deletedCount) { response.status(404).json({ error: "Category not found." }); return; }
    response.status(204).end();
  } catch (error) { next(error); }
});

adminRoutes.get("/listings", async (request, response, next) => {
  try {
    const filter: Record<string, unknown> = {};
    const q = request.query.q;
    if (typeof q === "string" && q.trim()) {
      const expression = new RegExp(escapeRegex(q.trim().slice(0, 100)), "i");
      filter.$or = [{ title: expression }, { description: expression }];
    }
    if (typeof request.query.status === "string") {
      if (!["pending", "approved", "rejected", "sold", "active"].includes(request.query.status)) {
        response.status(400).json({ error: "Invalid listing status filter." }); return;
      }
      filter.status = request.query.status === "active" ? { $in: ["approved", "active"] } : request.query.status;
    }
    if (typeof request.query.categoryId === "string") {
      const categoryId = validId(request.query.categoryId);
      if (!categoryId) { response.status(400).json({ error: "Invalid categoryId." }); return; }
      filter.categoryId = categoryId;
    }
    const sortValue = request.query.sort;
    const sort: Sort = sortValue === "price-asc" ? { price: 1 }
      : sortValue === "price-desc" ? { price: -1 as const }
        : sortValue === "views" ? { views: -1 as const }
          : { createdAt: -1 as const };
    const listings = await getMongoDatabase().collection("listings").find(filter).sort(sort).limit(200).toArray();
    const sellerIds = listings.map((listing) => listing.sellerId).filter((id) => id instanceof ObjectId);
    const categories = listings.map((listing) => listing.categoryId).filter((id) => id instanceof ObjectId);
    const [sellers, categoryRows] = await Promise.all([
      sellerIds.length ? getMongoDatabase().collection("users").find({ _id: { $in: sellerIds } }).toArray() : [],
      categories.length ? getMongoDatabase().collection("categories").find({ _id: { $in: categories } }).toArray() : [],
    ]);
    const sellerNames = new Map(sellers.map((seller) => [seller._id.toString(), seller.name]));
    const categoryNames = new Map(categoryRows.map((category) => [category._id.toString(), category.name]));
    response.json({ listings: listings.map((listing) => ({
      id: listing._id.toString(), title: listing.title, description: listing.description, price: listing.price,
      categoryId: listing.categoryId?.toString(), categoryName: categoryNames.get(listing.categoryId?.toString()),
      condition: listing.condition, location: listing.location, images: listing.images,
      sellerId: listing.sellerId?.toString(), sellerName: sellerNames.get(listing.sellerId?.toString()),
      status: listing.status, isFeatured: listing.isFeatured, views: listing.views, createdAt: listing.createdAt,
    })) });
  } catch (error) { next(error); }
});

adminRoutes.patch("/listings/:listingId/decision", async (request, response, next) => {
  try {
    const listingId = validId(request.params.listingId);
    const status = request.body?.status;
    if (!listingId) { response.status(404).json({ error: "Listing not found." }); return; }
    if (status !== "approved" && status !== "rejected") { response.status(400).json({ error: "status must be approved or rejected." }); return; }
    const listing = await getMongoDatabase().collection("listings").findOneAndUpdate(
      { _id: listingId, status: "pending" }, { $set: { status, updatedAt: new Date() } }, { returnDocument: "after" },
    );
    if (!listing) { response.status(409).json({ error: "Only pending listings can be moderated." }); return; }
    response.json({ listing: { id: listing._id.toString(), status: listing.status } });
  } catch (error) { next(error); }
});

adminRoutes.patch("/listings/:listingId/featured", async (request, response, next) => {
  try {
    const listingId = validId(request.params.listingId);
    const isFeatured = request.body?.isFeatured;
    if (!listingId) { response.status(404).json({ error: "Listing not found." }); return; }
    if (typeof isFeatured !== "boolean") { response.status(400).json({ error: "isFeatured must be a boolean." }); return; }
    const listing = await getMongoDatabase().collection("listings").findOneAndUpdate(
      { _id: listingId, status: "approved" }, { $set: { isFeatured } }, { returnDocument: "after" },
    );
    if (!listing) { response.status(404).json({ error: "Approved listing not found." }); return; }
    response.json({ listing: { id: listing._id.toString(), isFeatured: listing.isFeatured } });
  } catch (error) { next(error); }
});

adminRoutes.delete("/listings/:listingId", async (request, response, next) => {
  try {
    const listingId = validId(request.params.listingId);
    if (!listingId) { response.status(404).json({ error: "Listing not found." }); return; }
    const collection = getMongoDatabase().collection("listings");
    const listing = await collection.findOne({ _id: listingId }, { projection: { images: 1 } });
    if (!listing) { response.status(404).json({ error: "Listing not found." }); return; }
    const result = await collection.deleteOne({ _id: listingId });
    if (!result.deletedCount) { response.status(404).json({ error: "Listing not found." }); return; }
    await getMongoDatabase().collection("users").updateMany(
      { wishlist: listingId },
      [{ $set: { wishlist: { $filter: { input: { $ifNull: ["$wishlist", []] }, as: "item", cond: { $ne: ["$$item", listingId] } } } } }],
    );
    if (Array.isArray(listing.images) && listing.images.length) {
      await removeListingImages(listing.images as string[]).catch(() => undefined);
    }
    response.status(204).end();
  } catch (error) { next(error); }
});

adminRoutes.get("/reviews", async (_request, response, next) => {
  try {
    const db = getMongoDatabase();
    const reviews = await db.collection("reviews").find({}).sort({ createdAt: -1 }).toArray();
    const userIds = [...new Set(reviews.flatMap((review) => [review.reviewerId?.toString(), review.sellerId?.toString()]).filter(Boolean))].map((id) => new ObjectId(id));
    const listingIds = [...new Set(reviews.map((review) => review.listingId?.toString()).filter(Boolean))].map((id) => new ObjectId(id));
    const [users, listings] = await Promise.all([
      userIds.length ? db.collection("users").find({ _id: { $in: userIds } }, { projection: { name: 1, email: 1, businessName: 1 } }).toArray() : [],
      listingIds.length ? db.collection("listings").find({ _id: { $in: listingIds } }, { projection: { title: 1 } }).toArray() : [],
    ]);
    const userById = new Map(users.map((user) => [user._id.toString(), user]));
    const listingById = new Map(listings.map((listing) => [listing._id.toString(), listing]));
    response.json({
      reviews: reviews.map((review) => {
        const reviewer = userById.get(review.reviewerId?.toString());
        const seller = userById.get(review.sellerId?.toString());
        return {
          id: review._id.toString(), orderId: review.orderId.toString(), rating: review.rating,
          comment: review.comment, createdAt: review.createdAt,
          reviewer: reviewer ? { name: reviewer.name, email: reviewer.email } : null,
          seller: seller ? { name: seller.businessName || seller.name, email: seller.email } : null,
          listingTitle: listingById.get(review.listingId?.toString())?.title ?? "Listing removed",
        };
      }),
    });
  } catch (error) { next(error); }
});

adminRoutes.delete("/reviews/:reviewId", async (request, response, next) => {
  try {
    const reviewId = validId(request.params.reviewId);
    if (!reviewId) { response.status(404).json({ error: "Review not found." }); return; }
    const result = await getMongoDatabase().collection("reviews").deleteOne({ _id: reviewId });
    if (result.deletedCount !== 1) { response.status(404).json({ error: "Review not found." }); return; }
    response.json({ removed: true });
  } catch (error) { next(error); }
});

adminRoutes.patch("/seller-applications/:applicationId/reject", async (request, response, next) => {
  const applicationId = validId(request.params.applicationId);
  if (!applicationId) { response.status(404).json({ error: "Seller application not found." }); return; }
  const session = createMongoClient().startSession();
  let rejectedApplication: Record<string, unknown> | undefined;
  try {
    await session.withTransaction(async () => {
      const db = getMongoDatabase();
      const application = await db.collection("sellerApplications").findOne(
        { _id: applicationId, status: "pending" }, { session },
      );
      if (!application) throw new Error("APPLICATION_NOT_PENDING");
      const applicant = await db.collection<AuthenticatedBusinessUser>("users").findOne(
        { _id: application.userId }, { session },
      );
      if (
        !applicant ||
        (applicant.role !== "user" && !(applicant.role === "seller" && ["pending", "rejected"].includes(applicant.sellerStatus ?? "")))
      ) throw new Error("APPLICANT_NOT_ELIGIBLE");
      if (applicant.role === "seller") {
        const sellerUpdate = await db.collection<AuthenticatedBusinessUser>("users").updateOne(
          { _id: applicant._id, role: "seller", sellerStatus: { $in: ["pending", "rejected"] } },
          { $set: { sellerStatus: "rejected", updatedAt: new Date() } },
          { session },
        );
        if (sellerUpdate.modifiedCount !== 1) throw new Error("APPLICANT_NOT_ELIGIBLE");
      }
      const reviewedAt = new Date();
      const updated = await db.collection("sellerApplications").findOneAndUpdate(
        { _id: applicationId, status: "pending" },
        { $set: { status: "rejected", reviewedBy: request.authUser!._id, reviewedAt } },
        { session, returnDocument: "after" },
      );
      if (!updated) throw new Error("APPLICATION_NOT_PENDING");
      rejectedApplication = {
        id: updated._id.toString(), userId: updated.userId.toString(), businessName: updated.businessName,
        status: updated.status, reviewedBy: updated.reviewedBy.toString(), reviewedAt: updated.reviewedAt,
      };
    });
    response.json({ application: rejectedApplication });
  } catch (error) {
    if (error instanceof Error && error.message === "APPLICATION_NOT_PENDING") {
      const exists = await getMongoDatabase().collection("sellerApplications").findOne({ _id: applicationId }, { projection: { _id: 1 } });
      response.status(exists ? 409 : 404).json({ error: exists ? "Only pending applications can be rejected." : "Seller application not found." });
      return;
    }
    if (error instanceof Error && error.message === "APPLICANT_NOT_ELIGIBLE") {
      response.status(409).json({ error: "The applicant is no longer eligible for seller review." }); return;
    }
    next(error);
  } finally { await session.endSession(); }
});

adminRoutes.patch("/seller-applications/:applicationId/approve", async (request, response, next) => {
  const applicationId = validId(request.params.applicationId);
  if (!applicationId) {
    response.status(404).json({ error: "Seller application not found." });
    return;
  }

  const client = createMongoClient();
  const session = client.startSession();
  let approvedApplication: Record<string, unknown> | undefined;
  try {
    await session.withTransaction(async () => {
      const db = getMongoDatabase();
      const application = await db.collection("sellerApplications").findOne(
        { _id: applicationId, status: "pending" },
        { session },
      );
      if (!application) throw new Error("APPLICATION_NOT_PENDING");
      const reviewedAt = new Date();
      const applicationResult = await db.collection("sellerApplications").updateOne(
        { _id: applicationId, status: "pending" },
        { $set: { status: "approved", reviewedBy: request.authUser!._id, reviewedAt } },
        { session },
      );
      if (applicationResult.modifiedCount !== 1) throw new Error("APPLICATION_NOT_PENDING");
      const userResult = await db.collection<AuthenticatedBusinessUser>("users").updateOne(
        { _id: application.userId, $or: [{ role: "user" }, { role: "seller", sellerStatus: { $in: ["pending", "rejected"] } }] },
        { $set: { role: "seller", sellerStatus: "approved", updatedAt: new Date() } },
        { session },
      );
      if (userResult.modifiedCount !== 1) throw new Error("APPLICANT_NOT_USER");
      approvedApplication = {
        id: applicationId.toString(),
        userId: application.userId.toString(),
        businessName: application.businessName,
        status: "approved",
        reviewedBy: request.authUser!._id.toString(),
        reviewedAt,
      };
    });
    response.json({ application: approvedApplication });
  } catch (error) {
    if (error instanceof Error && error.message === "APPLICATION_NOT_PENDING") {
      response.status(409).json({ error: "Only pending applications can be approved." });
      return;
    }
    if (error instanceof Error && error.message === "APPLICANT_NOT_USER") {
      response.status(409).json({ error: "The applicant is no longer an eligible user." });
      return;
    }
    next(error);
  } finally {
    await session.endSession();
  }
});
