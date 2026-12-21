"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/feedback/spinner";
import { ListingImage } from "@/components/listings/listing-image";
import { type PublicListing } from "@/lib/public-api";
import { toast } from "@/lib/toast";
import { getWishlist, removeFromWishlist, removeWishlistItem } from "@/lib/wishlist";

const money = (value: number) => `${value.toFixed(2)} BDT`;

export function WishlistPanel() {
  const [listings, setListings] = useState<PublicListing[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [removingId, setRemovingId] = useState("");

  useEffect(() => {
    let active = true;
    getWishlist()
      .then((data) => {
        if (!active) return;
        setListings(data.listings);
        setError("");
      })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : "Could not load your wishlist.";
        setError(message);
        toast.error(message);
      });
    return () => { active = false; };
  }, [attempt]);

  async function removeListing(listing: PublicListing) {
    if (removingId) return;
    setRemovingId(listing.id);
    setError("");
    try {
      const result = await removeFromWishlist(listing.id);
      setListings((current) => current ? removeWishlistItem(current, listing.id) : current);
      toast.success(result.removed ? "Removed from wishlist." : "Listing is no longer in your wishlist.");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Listing could not be removed from your wishlist.";
      setError(message);
      toast.error(message);
    } finally {
      setRemovingId("");
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
      <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-800">Buyer workspace</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-stone-950 sm:text-4xl">My wishlist</h1>
      <p className="mt-2 max-w-2xl text-stone-600">Listings you have saved to revisit and buy later.</p>

      {listings && (
        <p className="mt-4 text-sm font-semibold text-emerald-900">
          {listings.length} saved {listings.length === 1 ? "listing" : "listings"}
        </p>
      )}

      {error && (
        <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => { setListings(null); setError(""); setAttempt((value) => value + 1); }}
            className="font-bold underline"
          >
            Try again
          </button>
        </div>
      )}

      {!listings && !error && (
        <div role="status" className="mt-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <Spinner label="Loading your wishlist…" />
        </div>
      )}

      {listings?.length === 0 && (
        <div className="mt-6 rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
          <h2 className="text-xl font-bold text-stone-900">Your wishlist is empty</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-stone-600">Save listings you want to think about or buy later. Use the Save to wishlist button on any listing page.</p>
          <Link href="/browse" className="mt-5 inline-flex rounded-full bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-900">Browse listings</Link>
        </div>
      )}

      {!!listings?.length && (
        <ul className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {listings.map((listing) => (
            <li key={listing.id} className="flex h-full flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
              <Link href={`/listings/${encodeURIComponent(listing.id)}`} className="block" aria-label={`View details for ${listing.title}`}>
                <div className="relative aspect-[4/3] bg-stone-100">
                  <ListingImage src={listing.images?.[0]} alt={listing.title} fill sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw" />
                  <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-[11px] font-bold capitalize tracking-wide text-stone-700 shadow-sm">{listing.condition}</span>
                </div>
              </Link>
              <div className="flex flex-1 flex-col p-5">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-800">{listing.category.name}</p>
                <div className="mt-2 flex items-start justify-between gap-3">
                  <Link href={`/listings/${encodeURIComponent(listing.id)}`} className="min-w-0 text-lg font-bold text-stone-900 hover:text-emerald-900 hover:underline">{listing.title}</Link>
                  <p className="shrink-0 font-extrabold text-emerald-900">{money(listing.price)}</p>
                </div>
                <p className="mt-2 line-clamp-2 text-sm leading-6 text-stone-600">{listing.description}</p>
                <p className="mt-3 text-xs font-medium text-stone-500">{listing.location || "Location not listed"}</p>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
                  <Link href={`/listings/${encodeURIComponent(listing.id)}`} className="text-sm font-bold text-emerald-800 hover:underline">View details</Link>
                  <button
                    type="button"
                    onClick={() => void removeListing(listing)}
                    disabled={removingId === listing.id}
                    className="rounded-xl border border-red-200 px-3 py-2 text-sm font-bold text-red-700 transition hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
                  >
                    {removingId === listing.id ? <Spinner label="Removing…" className="text-sm font-bold text-red-700" /> : "Remove"}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
