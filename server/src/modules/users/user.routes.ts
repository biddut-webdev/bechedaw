import { Router } from "express";
import { ObjectId } from "mongodb";
import { getMongoDatabase } from "../../config/mongodb.ts";
import { authenticate } from "../../middleware/authenticate.ts";
import { authorizeOwner } from "../../middleware/authorizeOwner.ts";
import { authorizeRole, requireApprovedSeller } from "../../middleware/authorizeRole.ts";
import type { AuthenticatedBusinessUser } from "../../types/express.ts";
import { mapPublicListings } from "../listings/listing.routes.ts";
import { getAvailableWishlistListings } from "./wishlist.ts";

export const userRoutes = Router();
const buyerAccess = [authenticate, authorizeRole("user", "seller")];

function publicUser(user: AuthenticatedBusinessUser) {
  return {
    id: user._id.toHexString(),
    name: user.name,
    email: user.email,
    profileImage: user.profileImage,
    phone: user.phone ?? "",
    address: user.address ?? "",
    businessName: user.businessName ?? "",
    businessDescription: user.businessDescription ?? "",
    role: user.role,
    ...(user.sellerStatus ? { sellerStatus: user.sellerStatus } : {}),
    ...(user.role === "seller" ? { identityVerificationStatus: user.identityVerificationStatus ?? "unverified" } : {}),
  };
}

userRoutes.get("/me", authenticate, (request, response) => {
  response.json({ user: publicUser(request.authUser!) });
});

userRoutes.patch("/me", authenticate, async (request, response, next) => {
  try {
    const body = request.body && typeof request.body === "object" && !Array.isArray(request.body)
      ? request.body as Record<string, unknown>
      : null;
    if (!body) {
      response.status(400).json({ error: "Provide profile fields to update." });
      return;
    }
    const allowedFields = new Set(["name", "profileImage", "phone", "address"]);
    const unknownFields = Object.keys(body).filter((key) => !allowedFields.has(key));
    if (unknownFields.length) {
      response.status(400).json({ error: "Only name, profile image, phone number, and address can be updated." });
      return;
    }
    if (!Object.keys(body).length) {
      response.status(400).json({ error: "Provide at least one profile field to update." });
      return;
    }

    const updates: Record<string, string | Date> = {};
    if (Object.prototype.hasOwnProperty.call(body, "name")) {
      if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 100) {
        response.status(400).json({ error: "Name is required and must be 100 characters or fewer." });
        return;
      }
      updates.name = body.name.trim();
    }
    if (Object.prototype.hasOwnProperty.call(body, "profileImage")) {
      if (typeof body.profileImage !== "string" || body.profileImage.trim().length > 2048) {
        response.status(400).json({ error: "Enter a valid profile image URL." });
        return;
      }
      const profileImage = body.profileImage.trim();
      if (profileImage) {
        try {
          const imageUrl = new URL(profileImage);
          if (imageUrl.protocol !== "http:" && imageUrl.protocol !== "https:") throw new Error();
        } catch {
          response.status(400).json({ error: "Enter a valid profile image URL." });
          return;
        }
      }
      updates.profileImage = profileImage;
    }
    if (Object.prototype.hasOwnProperty.call(body, "phone")) {
      if (typeof body.phone !== "string" || body.phone.trim().length > 50) {
        response.status(400).json({ error: "Phone number must be 50 characters or fewer." });
        return;
      }
      updates.phone = body.phone.trim();
    }
    if (Object.prototype.hasOwnProperty.call(body, "address")) {
      if (typeof body.address !== "string" || body.address.trim().length > 500) {
        response.status(400).json({ error: "Address must be 500 characters or fewer." });
        return;
      }
      updates.address = body.address.trim();
    }

    const updated = await getMongoDatabase()
      .collection<AuthenticatedBusinessUser>("users")
      .findOneAndUpdate(
        { _id: request.authUser!._id },
        { $set: { ...updates, updatedAt: new Date() } },
        { returnDocument: "after" },
      );
    if (!updated) {
      response.status(404).json({ error: "User account not found." });
      return;
    }
    response.json({ user: publicUser(updated) });
  } catch (error) {
    next(error);
  }
});

userRoutes.patch("/me/seller-profile", authenticate, authorizeRole("seller"), requireApprovedSeller, async (request, response, next) => {
  try {
    const body = request.body && typeof request.body === "object" && !Array.isArray(request.body)
      ? request.body as Record<string, unknown>
      : {};
    const updates: Record<string, string | Date> = {};

    if (Object.prototype.hasOwnProperty.call(body, "businessName")) {
      if (typeof body.businessName !== "string" || !body.businessName.trim() || body.businessName.trim().length > 120) {
        response.status(400).json({ error: "Business name is required and must be 120 characters or fewer." });
        return;
      }
      updates.businessName = body.businessName.trim();
    }
    if (Object.prototype.hasOwnProperty.call(body, "businessDescription")) {
      if (typeof body.businessDescription !== "string" || !body.businessDescription.trim() || body.businessDescription.trim().length > 2000) {
        response.status(400).json({ error: "Business description is required and must be 2,000 characters or fewer." });
        return;
      }
      updates.businessDescription = body.businessDescription.trim();
    }
    if (Object.prototype.hasOwnProperty.call(body, "phone")) {
      if (typeof body.phone !== "string" || body.phone.trim().length > 50) {
        response.status(400).json({ error: "Phone number must be 50 characters or fewer." });
        return;
      }
      updates.phone = body.phone.trim();
    }
    if (Object.prototype.hasOwnProperty.call(body, "address")) {
      if (typeof body.address !== "string" || body.address.trim().length > 500) {
        response.status(400).json({ error: "Address must be 500 characters or fewer." });
        return;
      }
      updates.address = body.address.trim();
    }
    if (Object.prototype.hasOwnProperty.call(body, "profileImage")) {
      if (typeof body.profileImage !== "string" || body.profileImage.trim().length > 2048) {
        response.status(400).json({ error: "Enter a valid profile image URL." });
        return;
      }
      try {
        const imageUrl = new URL(body.profileImage.trim());
        if (imageUrl.protocol !== "http:" && imageUrl.protocol !== "https:") throw new Error();
      } catch {
        response.status(400).json({ error: "Enter a valid profile image URL." });
        return;
      }
      updates.profileImage = body.profileImage.trim();
    }

    if (Object.keys(updates).length === 0) {
      response.status(400).json({ error: "Provide at least one profile field to update." });
      return;
    }

    const updated = await getMongoDatabase()
      .collection<AuthenticatedBusinessUser>("users")
      .findOneAndUpdate(
        { _id: request.authUser!._id, role: "seller", sellerStatus: "approved" },
        { $set: { ...updates, updatedAt: new Date() } },
        { returnDocument: "after" },
      );
    if (!updated) {
      response.status(404).json({ error: "Seller account not found." });
      return;
    }
    response.json({ user: publicUser(updated) });
  } catch (error) {
    next(error);
  }
});

userRoutes.get("/me/wishlist", ...buyerAccess, async (request, response, next) => {
  try {
    const db = getMongoDatabase();
    const user = await db.collection<AuthenticatedBusinessUser>("users")
      .findOne({ _id: request.authUser!._id }, { projection: { wishlist: 1 } });
    if (!user) {
      response.status(404).json({ error: "User account not found." });
      return;
    }
    const listings = await mapPublicListings(await getAvailableWishlistListings(db, user.wishlist));
    response.json({ listings, count: listings.length });
  } catch (error) {
    next(error);
  }
});

userRoutes.post("/me/wishlist", ...buyerAccess, async (request, response, next) => {
  try {
    const rawListingId = request.body?.listingId;
    const listingId = typeof rawListingId === "string" && ObjectId.isValid(rawListingId)
      ? new ObjectId(rawListingId)
      : undefined;
    if (!listingId) {
      response.status(400).json({ error: "A valid listingId is required." });
      return;
    }
    const db = getMongoDatabase();
    const listing = await db.collection("listings").findOne(
      { _id: listingId, status: "approved" },
      { projection: { _id: 1, categoryId: 1 } },
    );
    if (!listing) {
      response.status(404).json({ error: "Listing not found." });
      return;
    }
    const activeCategory = await db.collection("categories").findOne(
      { _id: listing.categoryId, isActive: true },
      { projection: { _id: 1 } },
    );
    if (!activeCategory) {
      response.status(404).json({ error: "Listing not found." });
      return;
    }
    const result = await db.collection<AuthenticatedBusinessUser>("users").updateOne(
      { _id: request.authUser!._id, wishlist: { $ne: listingId } },
      { $addToSet: { wishlist: listingId }, $set: { updatedAt: new Date() } },
    );
    const user = await db.collection<AuthenticatedBusinessUser>("users")
      .findOne({ _id: request.authUser!._id }, { projection: { wishlist: 1 } });
    if (!user) {
      response.status(404).json({ error: "User account not found." });
      return;
    }
    const wishlist = await getAvailableWishlistListings(db, user.wishlist);
    response.status(result.modifiedCount ? 201 : 200).json({
      saved: true,
      alreadySaved: result.modifiedCount === 0,
      listingId: listingId.toString(),
      wishlistCount: wishlist.length,
    });
  } catch (error) {
    next(error);
  }
});

userRoutes.delete("/me/wishlist/:listingId", ...buyerAccess, async (request, response, next) => {
  try {
    const rawListingId = request.params.listingId;
    const listingId = typeof rawListingId === "string" && ObjectId.isValid(rawListingId)
      ? new ObjectId(rawListingId)
      : undefined;
    if (!listingId) {
      response.status(400).json({ error: "A valid listingId is required." });
      return;
    }
    const db = getMongoDatabase();
    const result = await db.collection<AuthenticatedBusinessUser>("users").updateOne(
      { _id: request.authUser!._id, wishlist: listingId },
      { $pull: { wishlist: listingId }, $set: { updatedAt: new Date() } },
    );
    const user = await db.collection<AuthenticatedBusinessUser>("users")
      .findOne({ _id: request.authUser!._id }, { projection: { wishlist: 1 } });
    if (!user) {
      response.status(404).json({ error: "User account not found." });
      return;
    }
    const wishlist = await getAvailableWishlistListings(db, user.wishlist);
    response.json({
      removed: result.modifiedCount > 0,
      listingId: listingId.toString(),
      wishlistCount: wishlist.length,
    });
  } catch (error) {
    next(error);
  }
});

userRoutes.get("/:userId", authenticate, authorizeOwner(), async (request, response, next) => {
  try {
    const userId = request.params.userId;
    if (typeof userId !== "string" || !ObjectId.isValid(userId)) {
      response.status(404).json({ error: "User not found." });
      return;
    }

    const user = await getMongoDatabase()
      .collection<AuthenticatedBusinessUser>("users")
      .findOne({ _id: new ObjectId(userId) });

    if (!user) {
      response.status(404).json({ error: "User not found." });
      return;
    }

    response.json({ user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});
