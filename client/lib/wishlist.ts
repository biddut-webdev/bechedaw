import { protectedApi } from "./protected-api";
import type { PublicListing } from "./public-api";

export type WishlistListResponse = { listings: PublicListing[]; count: number };
export type WishlistAddResponse = { saved: true; alreadySaved: boolean; listingId: string; wishlistCount: number };
export type WishlistRemoveResponse = { removed: boolean; listingId: string; wishlistCount: number };

export function getWishlist(): Promise<WishlistListResponse> {
  return protectedApi<WishlistListResponse>("/api/users/me/wishlist");
}

export function addToWishlist(listingId: string): Promise<WishlistAddResponse> {
  return protectedApi<WishlistAddResponse>("/api/users/me/wishlist", {
    method: "POST",
    body: JSON.stringify({ listingId }),
  });
}

export function removeFromWishlist(listingId: string): Promise<WishlistRemoveResponse> {
  return protectedApi<WishlistRemoveResponse>(`/api/users/me/wishlist/${encodeURIComponent(listingId)}`, {
    method: "DELETE",
  });
}

export function isListingSaved(listings: Array<{ id: string }>, listingId: string): boolean {
  return listings.some((listing) => listing.id === listingId);
}

export function removeWishlistItem<T extends { id: string }>(listings: T[], listingId: string): T[] {
  return listings.filter((listing) => listing.id !== listingId);
}
