import { ObjectId, type Db, type Document } from "mongodb";

export function wishlistObjectIds(wishlist: unknown): ObjectId[] {
  if (!Array.isArray(wishlist)) return [];
  const unique = new Map<string, ObjectId>();
  for (const value of wishlist) {
    if (value instanceof ObjectId) {
      unique.set(value.toHexString(), value);
    } else if (typeof value === "string" && ObjectId.isValid(value)) {
      const id = new ObjectId(value);
      unique.set(id.toHexString(), id);
    }
  }
  return [...unique.values()];
}

export async function getAvailableWishlistListings(db: Db, wishlist: unknown): Promise<Document[]> {
  const ids = wishlistObjectIds(wishlist);
  if (!ids.length) return [];
  const activeCategories = await db.collection("categories")
    .find({ isActive: true }, { projection: { _id: 1 } })
    .toArray();
  const categoryIds = activeCategories.map((category) => category._id);
  if (!categoryIds.length) return [];
  const listings = await db.collection("listings").find({
    _id: { $in: ids },
    status: "approved",
    categoryId: { $in: categoryIds },
  }).toArray();
  const listingById = new Map(listings.map((listing) => [listing._id.toString(), listing]));
  return ids.reverse().flatMap((id) => {
    const listing = listingById.get(id.toString());
    return listing ? [listing] : [];
  });
}
