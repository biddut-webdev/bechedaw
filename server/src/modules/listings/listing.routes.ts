import { Router, type RequestHandler } from "express";
import { ObjectId, type Document, type Sort } from "mongodb";
import { getMongoDatabase } from "../../config/mongodb.ts";
import { authenticate } from "../../middleware/authenticate.ts";
import { authorizeRole, requireApprovedSeller } from "../../middleware/authorizeRole.ts";
import { isListingImageReference, ListingImageStorageError, listingImageType, readListingImage, removeListingImages, storeListingImages, type UploadedImage } from "./imageStorage.ts";

export const listingRoutes = Router();

const listingConditions = new Set(["new", "like-new", "used", "refurbished"]);
const listingSorts: Record<string, Sort> = {
  newest: { createdAt: -1 },
  "price-asc": { price: 1, createdAt: -1 },
  "price-desc": { price: -1, createdAt: -1 },
  views: { views: -1, createdAt: -1 },
  popularity: { views: -1, createdAt: -1 },
};

function escapeRegex(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
function positiveLimit(value: unknown, fallback: number): number {
  if (typeof value !== "string") return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, 48) : fallback;
}
function validId(value: unknown): ObjectId | undefined {
  return typeof value === "string" && ObjectId.isValid(value) ? new ObjectId(value) : undefined;
}
function optionalQuery(value: unknown): { value?: string; invalid?: boolean } {
  if (value === undefined || value === "") return {};
  if (typeof value !== "string") return { invalid: true };
  return { value: value.trim() };
}
function parseIntegerQuery(value: string): number | undefined {
  return /^\d+$/.test(value) ? Number(value) : undefined;
}

function validateListingBody(body: Record<string, unknown>, requireUploadedImages = true): string | undefined {
  for (const field of ["title", "description", "location"] as const) {
    if (typeof body[field] !== "string" || !body[field].trim()) return `${field} is required.`;
  }
  if (!validId(body.categoryId)) return "A valid category is required.";
  if (!new Set(["new", "like-new", "used", "refurbished"]).has(String(body.condition))) return "Condition is invalid.";
  if (typeof body.price !== "number" || !Number.isFinite(body.price) || body.price < 0) return "Price must be a non-negative number.";
  if (!Array.isArray(body.images)) return "Images must be an array.";
  if (requireUploadedImages && body.images.length === 0) return "At least one listing image is required.";
  if (requireUploadedImages && body.images.some((image) => !image || typeof image !== "object" || !("contentType" in image) || !("contentBase64" in image))) {
    return "Each new image must include contentType and contentBase64.";
  }
  return undefined;
}

const listingImageProxyPrefix = "/api/listings/images/";

function listingImageUrl(image: unknown): string | undefined {
  if (typeof image !== "string") return undefined;
  const value = image.trim();
  if (!value) return undefined;
  if (isListingImageReference(value)) return `${listingImageProxyPrefix}${encodeURIComponent(value)}`;
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith(listingImageProxyPrefix)) {
    try {
      const raw = value.slice(listingImageProxyPrefix.length).split(/[?#]/)[0];
      const decoded = decodeURIComponent(raw);
      return isListingImageReference(decoded) ? `${listingImageProxyPrefix}${encodeURIComponent(decoded)}` : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function listingImageUrls(images: unknown): string[] {
  if (!Array.isArray(images)) return [];
  return images.map(listingImageUrl).filter((image): image is string => Boolean(image));
}

export async function mapPublicListings(rawListings: Document[]) {
  const db = getMongoDatabase();
  const categoryIds = rawListings.map((listing) => listing.categoryId).filter((id) => id instanceof ObjectId);
  const categories = categoryIds.length ? await db.collection("categories").find({ _id: { $in: categoryIds }, isActive: true }).toArray() : [];
  const categoryById = new Map(categories.map((category) => [category._id.toString(), category]));
  const sellerIds = [...new Map(rawListings
    .filter((listing) => listing.sellerId instanceof ObjectId)
    .map((listing) => [listing.sellerId.toString(), listing.sellerId as ObjectId])).values()];
  const trustRows = sellerIds.length ? await db.collection("reviews").aggregate<{
    _id: ObjectId;
    averageRating: number;
    reviewCount: number;
  }>([
    { $match: { sellerId: { $in: sellerIds }, rating: { $gte: 1, $lte: 5 } } },
    { $lookup: { from: "orders", localField: "orderId", foreignField: "_id", as: "verifiedOrder" } },
    { $unwind: "$verifiedOrder" },
    {
      $match: {
        "verifiedOrder.status": "delivered",
        "verifiedOrder.paymentStatus": "paid",
        $expr: {
          $and: [
            { $eq: ["$reviewerId", "$verifiedOrder.buyerId"] },
            { $eq: ["$sellerId", "$verifiedOrder.sellerId"] },
            { $eq: ["$listingId", "$verifiedOrder.listingId"] },
          ],
        },
      },
    },
    { $group: { _id: "$sellerId", averageRating: { $avg: "$rating" }, reviewCount: { $sum: 1 } } },
  ]).toArray() : [];
  const trustBySeller = new Map(trustRows.map((row) => [row._id.toString(), {
    averageRating: row.averageRating,
    reviewCount: row.reviewCount,
  }]));
  return rawListings.filter((listing) => categoryById.has(listing.categoryId?.toString())).map((listing) => {
    const category = categoryById.get(listing.categoryId.toString())!;
    const sellerId = listing.sellerId?.toString();
    return {
      id: listing._id.toString(), title: listing.title, description: listing.description, price: listing.price,
      sellerId,
      sellerTrust: sellerId ? trustBySeller.get(sellerId) ?? { averageRating: null, reviewCount: 0 } : { averageRating: null, reviewCount: 0 },
      category: { id: category._id.toString(), name: category.name }, condition: listing.condition,
      location: listing.location,
      images: listingImageUrls(listing.images),
      views: typeof listing.views === "number" ? listing.views : 0,
      createdAt: listing.createdAt,
    };
  });
}

async function publicListingRows(filter: Document, limit: number) {
  const db = getMongoDatabase();
  const rawListings = await db.collection("listings").find(filter).sort({ createdAt: -1 }).limit(limit).toArray();
  return mapPublicListings(rawListings);
}

function sellerListing(listing: Document) {
  return {
    id: listing._id.toString(), title: listing.title, description: listing.description, price: listing.price,
    categoryId: listing.categoryId?.toString(), condition: listing.condition, location: listing.location,
    images: listingImageUrls(listing.images),
    status: listing.status, isFeatured: listing.isFeatured, views: listing.views, createdAt: listing.createdAt,
  };
}

const sellerOnly: RequestHandler[] = [authenticate, authorizeRole("seller"), requireApprovedSeller];

listingRoutes.get("/featured", async (request, response, next) => {
  try { response.json({ listings: await publicListingRows({ status: "approved", isFeatured: true }, positiveLimit(request.query.limit, 6)) }); }
  catch (error) { next(error); }
});

listingRoutes.get("/images/:reference", async (request, response, next) => {
  try {
    const reference = request.params.reference;
    if (typeof reference !== "string") { response.status(404).end(); return; }
    const exists = await getMongoDatabase().collection("listings").findOne({ status: "approved", images: reference }, { projection: { _id: 1 } });
    if (!exists) { response.status(404).end(); return; }
    const bytes = await readListingImage(reference);
    response.set({ "Content-Type": listingImageType(reference), "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" }).send(bytes);
  } catch (error) {
    if (error instanceof ListingImageStorageError) {
      if (error.status === 404) { response.status(404).end(); return; }
      response.status(error.status).json({ error: error.message }); return;
    }
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") { response.status(404).end(); return; }
    next(error);
  }
});

listingRoutes.get("/", async (request, response, next) => {
  try {
    const db = getMongoDatabase();
    const filter: Document = { status: "approved" };

    const q = optionalQuery(request.query.q);
    if (q.invalid) { response.status(400).json({ error: "Search query must be a single text value." }); return; }
    if (q.value) {
      const expression = new RegExp(escapeRegex(q.value.slice(0, 100)), "i");
      filter.$or = [{ title: expression }, { description: expression }];
    }

    const categoryQuery = optionalQuery(request.query.categoryId);
    if (categoryQuery.invalid) { response.status(400).json({ error: "Choose a valid category filter." }); return; }
    if (categoryQuery.value) {
      const categoryId = validId(categoryQuery.value);
      if (!categoryId) { response.status(400).json({ error: "Choose a valid category filter." }); return; }
      const activeCategory = await db.collection("categories").findOne({ _id: categoryId, isActive: true }, { projection: { _id: 1 } });
      filter.categoryId = activeCategory ? categoryId : { $in: [] };
    } else {
      const activeCategories = await db.collection("categories").find({ isActive: true }, { projection: { _id: 1 } }).toArray();
      filter.categoryId = { $in: activeCategories.map((category) => category._id) };
    }

    const conditionQuery = optionalQuery(request.query.condition);
    if (conditionQuery.invalid) { response.status(400).json({ error: "Choose a valid condition filter." }); return; }
    if (conditionQuery.value) {
      if (!listingConditions.has(conditionQuery.value)) {
        response.status(400).json({ error: "Condition filter must be new, like-new, used, or refurbished." }); return;
      }
      filter.condition = conditionQuery.value;
    }

    const locationQuery = optionalQuery(request.query.location);
    if (locationQuery.invalid) { response.status(400).json({ error: "Location filter must be a single text value." }); return; }
    if (locationQuery.value) {
      filter.location = new RegExp(escapeRegex(locationQuery.value.slice(0, 100)), "i");
    }

    const priceFilter: { $gte?: number; $lte?: number } = {};
    for (const [key, label] of [["minPrice", "Minimum price"], ["maxPrice", "Maximum price"]] as const) {
      const priceQuery = optionalQuery(request.query[key]);
      if (priceQuery.invalid) { response.status(400).json({ error: `${label} must be a non-negative number.` }); return; }
      if (!priceQuery.value) continue;
      const parsed = Number(priceQuery.value);
      if (!Number.isFinite(parsed) || parsed < 0) {
        response.status(400).json({ error: `${label} must be a non-negative number.` }); return;
      }
      if (key === "minPrice") priceFilter.$gte = parsed; else priceFilter.$lte = parsed;
    }
    if (priceFilter.$gte !== undefined && priceFilter.$lte !== undefined && priceFilter.$gte > priceFilter.$lte) {
      response.status(400).json({ error: "Minimum price cannot be greater than maximum price." }); return;
    }
    if (Object.keys(priceFilter).length) filter.price = priceFilter;

    const sortQuery = optionalQuery(request.query.sort);
    if (sortQuery.invalid) { response.status(400).json({ error: "Sort must be newest, price-asc, price-desc, or views." }); return; }
    const sortKey = sortQuery.value || "newest";
    const sort = listingSorts[sortKey];
    if (!sort) { response.status(400).json({ error: "Sort must be newest, price-asc, price-desc, or views." }); return; }

    const pageQuery = optionalQuery(request.query.page);
    if (pageQuery.invalid) { response.status(400).json({ error: "Page must be a positive integer." }); return; }
    const page = pageQuery.value ? parseIntegerQuery(pageQuery.value) : 1;
    if (!page || page < 1) { response.status(400).json({ error: "Page must be a positive integer." }); return; }

    const limitQuery = optionalQuery(request.query.limit);
    if (limitQuery.invalid) { response.status(400).json({ error: "Limit must be an integer between 1 and 48." }); return; }
    const limit = limitQuery.value ? parseIntegerQuery(limitQuery.value) : 24;
    if (!limit || limit < 1 || limit > 48) {
      response.status(400).json({ error: "Limit must be an integer between 1 and 48." }); return;
    }

    const collection = db.collection("listings");
    const [total, rawListings] = await Promise.all([
      collection.countDocuments(filter),
      collection.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).toArray(),
    ]);
    const totalPages = Math.ceil(total / limit);
    response.json({
      listings: await mapPublicListings(rawListings),
      pagination: {
        page, limit, total, totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && totalPages > 0,
      },
    });
  } catch (error) { next(error); }
});

listingRoutes.get("/seller", ...sellerOnly, async (request, response, next) => {
  try {
    const listings = await getMongoDatabase().collection("listings").find({ sellerId: request.authUser!._id }).sort({ createdAt: -1 }).toArray();
    response.json({ listings: listings.map(sellerListing) });
  } catch (error) { next(error); }
});

listingRoutes.post("/", ...sellerOnly, async (request, response, next) => {
  let storedImages: string[] = [];
  try {
    const body = request.body as Record<string, unknown>;
    const validationError = validateListingBody(body);
    if (validationError) { response.status(400).json({ error: validationError }); return; }
    const categoryId = validId(body.categoryId)!;
    const category = await getMongoDatabase().collection("categories").findOne({ _id: categoryId, isActive: true });
    if (!category) { response.status(400).json({ error: "Choose an active category." }); return; }
    storedImages = await storeListingImages(body.images as UploadedImage[]);
    const now = new Date();
    const listing = {
      _id: new ObjectId(), title: (body.title as string).trim(), description: (body.description as string).trim(),
      images: storedImages, price: body.price, categoryId, condition: body.condition, location: (body.location as string).trim(),
      sellerId: request.authUser!._id, status: "pending", isFeatured: false, views: 0, createdAt: now, updatedAt: now,
    };
    await getMongoDatabase().collection("listings").insertOne(listing);
    response.status(201).json({ listing: sellerListing(listing) });
  } catch (error) {
    if (storedImages.length) await removeListingImages(storedImages).catch(() => undefined);
    if (error instanceof ListingImageStorageError) { response.status(error.status).json({ error: error.message }); return; }
    next(error);
  }
});

listingRoutes.get("/:listingId/seller", ...sellerOnly, async (request, response, next) => {
  try {
    const listingId = validId(request.params.listingId);
    if (!listingId) { response.status(404).json({ error: "Listing not found." }); return; }
    const listing = await getMongoDatabase().collection("listings").findOne({ _id: listingId, sellerId: request.authUser!._id });
    if (!listing) { response.status(404).json({ error: "Listing not found." }); return; }
    response.json({ listing: sellerListing(listing) });
  } catch (error) { next(error); }
});

listingRoutes.patch("/:listingId", ...sellerOnly, async (request, response, next) => {
  let newImages: string[] = [];
  try {
    const listingId = validId(request.params.listingId);
    if (!listingId) { response.status(404).json({ error: "Listing not found." }); return; }
    const collection = getMongoDatabase().collection("listings");
    const listing = await collection.findOne({ _id: listingId, sellerId: request.authUser!._id });
    if (!listing) { response.status(404).json({ error: "Listing not found." }); return; }
    const body = request.body as Record<string, unknown>;
    const hasConfirmedOrder = await getMongoDatabase().collection("orders").findOne({ listingId, status: "confirmed" }, { projection: { _id: 1 } });
    if (hasConfirmedOrder && ["price", "quantity", "sellerId", "status"].some((field) => Object.hasOwn(body, field))) {
      response.status(409).json({ error: "Price, quantity, ownership, and listing status cannot be changed while a confirmed order exists." });
      return;
    }
    const merged: Record<string, unknown> = { ...listing, ...body, images: [] };
    if (merged.categoryId instanceof ObjectId) merged.categoryId = merged.categoryId.toString();
    const validationError = validateListingBody(merged, false);
    if (validationError) { response.status(400).json({ error: validationError }); return; }
    if (body.images !== undefined && (!Array.isArray(body.images) || body.images.some((image) => !image || typeof image !== "object" || !("contentType" in image) || !("contentBase64" in image)))) {
      response.status(400).json({ error: "New images must include contentType and contentBase64." }); return;
    }
    const categoryId = validId(merged.categoryId)!;
    const category = await getMongoDatabase().collection("categories").findOne({ _id: categoryId, isActive: true });
    if (!category) { response.status(400).json({ error: "Choose an active category." }); return; }
    const additions = Array.isArray(body.images) ? body.images as UploadedImage[] : [];
    newImages = additions.length ? await storeListingImages(additions) : [];
    const retained = Array.isArray(body.existingImages)
      ? body.existingImages.flatMap((image): string[] => {
        if (typeof image !== "string") return [];
        const match = image.match(/^\/api\/listings\/images\/([0-9a-f-]{36}\.(?:jpg|png|webp))$/);
        return match && listing.images.includes(decodeURIComponent(match[1])) ? [decodeURIComponent(match[1])] : [];
      })
      : listing.images;
    const images = [...retained, ...newImages];
    const update = {
      title: (merged.title as string).trim(), description: (merged.description as string).trim(), price: merged.price,
      categoryId, condition: merged.condition, location: (merged.location as string).trim(), images, updatedAt: new Date(),
    };
    await collection.updateOne({ _id: listingId, sellerId: request.authUser!._id }, { $set: update });
    const removed = listing.images.filter((image: string) => !images.includes(image));
    if (removed.length) await removeListingImages(removed).catch(() => undefined);
    response.json({ listing: sellerListing({ ...listing, ...update }) });
  } catch (error) {
    if (newImages.length) await removeListingImages(newImages).catch(() => undefined);
    if (error instanceof ListingImageStorageError) { response.status(error.status).json({ error: error.message }); return; }
    next(error);
  }
});

listingRoutes.delete("/:listingId", ...sellerOnly, async (request, response, next) => {
  try {
    const listingId = validId(request.params.listingId);
    if (!listingId) { response.status(404).json({ error: "Listing not found." }); return; }
    const collection = getMongoDatabase().collection("listings");
    const listing = await collection.findOne({ _id: listingId, sellerId: request.authUser!._id }, { projection: { images: 1 } });
    if (!listing) { response.status(404).json({ error: "Listing not found." }); return; }
    const result = await collection.deleteOne({ _id: listingId, sellerId: request.authUser!._id });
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

async function verifiedListingReviews(listingId: ObjectId) {
  return getMongoDatabase().collection("reviews").aggregate<{
    id: string;
    rating: number;
    comment: string;
    reviewerName: string;
    createdAt: Date;
  }>([
    { $match: { listingId, rating: { $gte: 1, $lte: 5 } } },
    { $lookup: { from: "orders", localField: "orderId", foreignField: "_id", as: "verifiedOrder" } },
    { $unwind: "$verifiedOrder" },
    {
      $match: {
        "verifiedOrder.status": "delivered",
        "verifiedOrder.paymentStatus": "paid",
        $expr: {
          $and: [
            { $eq: ["$reviewerId", "$verifiedOrder.buyerId"] },
            { $eq: ["$sellerId", "$verifiedOrder.sellerId"] },
            { $eq: ["$listingId", "$verifiedOrder.listingId"] },
          ],
        },
      },
    },
    { $lookup: { from: "users", localField: "reviewerId", foreignField: "_id", as: "reviewer" } },
    { $unwind: { path: "$reviewer", preserveNullAndEmptyArrays: true } },
    { $sort: { createdAt: -1, _id: -1 } },
    {
      $project: {
        _id: 0,
        id: { $toString: "$_id" },
        rating: 1,
        comment: 1,
        reviewerName: { $ifNull: ["$reviewer.name", "Verified buyer"] },
        createdAt: 1,
      },
    },
  ]).toArray();
}

listingRoutes.get("/:listingId", async (request, response, next) => {
  try {
    const listingId = validId(request.params.listingId);
    if (!listingId) { response.status(404).json({ error: "Listing not found." }); return; }
    const db = getMongoDatabase();
    const listed = await db.collection("listings").findOne(
      { _id: listingId, status: "approved" },
      { projection: { categoryId: 1 } },
    );
    if (!listed || !(listed.categoryId instanceof ObjectId)) {
      response.status(404).json({ error: "Listing not found." }); return;
    }
    const activeCategory = await db.collection("categories").findOne(
      { _id: listed.categoryId, isActive: true },
      { projection: { _id: 1 } },
    );
    if (!activeCategory) { response.status(404).json({ error: "Listing not found." }); return; }
    const updated = await db.collection("listings").findOneAndUpdate(
      { _id: listingId, status: "approved", categoryId: listed.categoryId },
      { $inc: { views: 1 } },
      { returnDocument: "after" },
    );
    if (!updated) { response.status(404).json({ error: "Listing not found." }); return; }
    const [listing] = await mapPublicListings([updated]);
    if (!listing) { response.status(404).json({ error: "Listing not found." }); return; }
    response.json({ listing: { ...listing, reviews: await verifiedListingReviews(listingId) } });
  } catch (error) { next(error); }
});
