"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/feedback/spinner";
import { ListingImage } from "@/components/listings/listing-image";
import { getBusinessIdentity } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { getListing, type PublicListing } from "@/lib/public-api";
import { formatSellerTrust } from "@/lib/reviews";
import { toast } from "@/lib/toast";
import { addToWishlist, getWishlist, isListingSaved, removeFromWishlist } from "@/lib/wishlist";

const money = (value: number) => `${value.toFixed(2)} BDT`;

export function ListingDetails({ listingId }: { listingId: string }) {
  const [listing, setListing] = useState<PublicListing | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const { data: session, isPending } = authClient.useSession();
  const sessionUserId = session?.user?.id ?? null;
  const [identity, setIdentity] = useState<{ sessionUserId: string; id: string; role: string } | null>(null);
  const [savedState, setSavedState] = useState<{ key: string; saved: boolean } | null>(null);
  const [wishlistBusy, setWishlistBusy] = useState(false);
  const [wishlistErrorState, setWishlistErrorState] = useState<{ key: string; message: string } | null>(null);
  const currentIdentity = sessionUserId && identity?.sessionUserId === sessionUserId ? identity : null;
  const currentUserId = currentIdentity?.id ?? null;
  const canSave = Boolean(currentIdentity && (currentIdentity.role === "user" || currentIdentity.role === "seller"));
  const wishlistKey = currentUserId ? `${currentUserId}:${listingId}` : "";
  const saved = canSave && wishlistKey && savedState?.key === wishlistKey ? savedState.saved : null;
  const wishlistError = wishlistErrorState?.key === wishlistKey ? wishlistErrorState.message : "";

  useEffect(() => {
    if (!sessionUserId) return;
    let active = true;
    getBusinessIdentity()
      .then((user) => { if (active) setIdentity({ sessionUserId, id: user.id, role: user.role }); })
      .catch(() => { if (active) setIdentity(null); });
    return () => { active = false; };
  }, [sessionUserId]);

  useEffect(() => {
    let active = true;
    getListing(listingId).then(({ listing: result }) => {
      if (active) { setListing(result); setState("ready"); }
    }).catch((cause: unknown) => {
      if (active) { setError(cause instanceof Error ? cause.message : "Listing not found."); setState("error"); }
    });
    return () => { active = false; };
  }, [listingId]);

  useEffect(() => {
    if (!canSave || !wishlistKey) return;
    let active = true;
    getWishlist()
      .then((data) => { if (active) setSavedState({ key: wishlistKey, saved: isListingSaved(data.listings, listingId) }); })
      .catch(() => { if (active) setSavedState({ key: wishlistKey, saved: false }); });
    return () => { active = false; };
  }, [canSave, wishlistKey, listingId]);

  if (state === "loading") return <div role="status" aria-label="Loading listing details" className="grid gap-8 lg:grid-cols-2"><div className="aspect-[4/3] animate-pulse rounded-3xl bg-stone-200"/><div className="space-y-4 py-6"><div className="h-4 w-28 animate-pulse rounded bg-stone-200"/><div className="h-9 w-3/4 animate-pulse rounded bg-stone-200"/><div className="h-5 w-1/3 animate-pulse rounded bg-stone-100"/><div className="h-32 animate-pulse rounded bg-stone-100"/></div></div>;
  if (state === "error" || !listing) return <div role="alert" className="rounded-3xl border border-stone-200 bg-white p-10 text-center"><h1 className="text-2xl font-bold text-stone-900">This listing isn’t available</h1><p className="mt-2 text-stone-600">{error || "It may have been removed or is not publicly available."}</p><Link href="/browse" className="mt-5 inline-flex rounded-full bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white">Back to listings</Link></div>;

  const canBuy = !isPending && !!session && !!currentIdentity && (currentIdentity.role === "user" || currentIdentity.role === "seller") && currentIdentity.id !== listing.sellerId;

  async function toggleWishlist() {
    if (!canSave || wishlistBusy || saved === null) return;
    setWishlistBusy(true);
    setWishlistErrorState(null);
    try {
      if (saved) {
        const result = await removeFromWishlist(listingId);
        setSavedState({ key: wishlistKey, saved: false });
        toast.success(result.removed ? "Removed from wishlist." : "Listing is no longer in your wishlist.");
      } else {
        const result = await addToWishlist(listingId);
        setSavedState({ key: wishlistKey, saved: true });
        toast.success(result.alreadySaved ? "Listing is already in your wishlist." : "Added to wishlist.");
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Wishlist could not be updated.";
      setWishlistErrorState({ key: wishlistKey, message });
      toast.error(message);
    } finally {
      setWishlistBusy(false);
    }
  }

  const reviews = listing.reviews ?? [];

  return (
    <div className="space-y-10">
      <article className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-14">
        <div className="relative aspect-[4/3] overflow-hidden rounded-[1.75rem] bg-stone-100">
          <ListingImage src={listing.images?.[0]} alt={listing.title} fill priority sizes="(max-width: 1024px) 100vw, 60vw" />
        </div>
        <div className="py-2">
          <Link href={`/categories/${listing.category.id}`} className="text-xs font-extrabold uppercase tracking-[0.18em] text-emerald-800 hover:underline">{listing.category.name}</Link>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-stone-900 sm:text-4xl">{listing.title}</h1>
          <p className="mt-4 text-3xl font-black text-emerald-900">{money(listing.price)}</p>
          <p className="mt-2 text-sm font-semibold text-stone-700">Seller trust: {formatSellerTrust(listing.sellerTrust)}</p>
          <div className="mt-5 flex flex-wrap gap-2"><span className="rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold capitalize text-amber-900">{listing.condition}</span><span className="rounded-full bg-stone-100 px-3 py-1.5 text-xs font-semibold text-stone-700">{listing.location || "Location not listed"}</span></div>
          <div className="my-7 h-px bg-stone-200"/><h2 className="text-sm font-extrabold uppercase tracking-[0.14em] text-stone-800">About this find</h2><p className="mt-3 whitespace-pre-line leading-7 text-stone-600">{listing.description}</p>
          {canBuy ? (<>
            <Link href={`/dashboard/user/checkout/${listing.id}`} className="mt-8 inline-flex w-full items-center justify-center rounded-full bg-emerald-800 px-6 py-3.5 text-sm font-extrabold text-white transition hover:bg-emerald-900 sm:w-auto">Buy now <span aria-hidden="true" className="ml-2">→</span></Link>
            <p className="mt-3 text-xs leading-5 text-stone-500">Confirm delivery details before continuing to secure payment checkout.</p>
          </>) : (!isPending && !session ? <Link href="/login" className="mt-8 inline-flex w-full items-center justify-center rounded-full border border-emerald-800 px-6 py-3.5 text-sm font-extrabold text-emerald-900 transition hover:bg-emerald-50 sm:w-auto">Sign in to buy</Link> : null)}
          {canSave && (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => void toggleWishlist()}
                disabled={wishlistBusy || saved === null}
                aria-pressed={saved === true}
                className="inline-flex w-full items-center justify-center rounded-full border border-stone-300 bg-white px-6 py-3 text-sm font-extrabold text-stone-800 transition hover:bg-stone-50 disabled:cursor-wait disabled:opacity-60 sm:w-auto"
              >
                {wishlistBusy || saved === null
                  ? <Spinner label="Checking wishlist…" className="text-sm font-bold text-stone-800" />
                  : saved ? "Remove from wishlist" : "Save to wishlist"}
              </button>
              {wishlistError && <p role="alert" className="mt-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{wishlistError}</p>}
            </div>
          )}
          {!isPending && !session && (
            <p className="mt-3 text-xs text-stone-500"><Link href="/login" className="font-bold text-emerald-800 hover:underline">Sign in</Link> to save this listing to your wishlist.</p>
          )}
        </div>
      </article>

      <section aria-labelledby="listing-verified-reviews" className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-800">Community feedback</p>
            <h2 id="listing-verified-reviews" className="mt-1 text-2xl font-extrabold tracking-tight text-stone-950">Verified buyer reviews</h2>
          </div>
          <p className="text-sm font-semibold text-stone-600">{reviews.length} {reviews.length === 1 ? "review" : "reviews"} for this listing</p>
        </div>
        {reviews.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-stone-300 bg-stone-50/60 px-5 py-8 text-center">
            <h3 className="font-bold text-stone-900">No verified reviews yet</h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-stone-600">Reviews appear here after a buyer receives a paid, delivered order for this listing and shares feedback.</p>
          </div>
        ) : (
          <ul className="mt-5 grid gap-3">
            {reviews.map((review) => (
              <li key={review.id} className="rounded-2xl border border-stone-200 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-stone-900">{review.reviewerName}</p>
                    <p className="mt-1 text-xs text-stone-500">Verified purchase · {new Date(review.createdAt).toLocaleDateString()}</p>
                  </div>
                  <span aria-label={`${review.rating} out of 5 stars`} className="tracking-tight text-amber-500">
                    {"\u2605".repeat(review.rating)}<span className="text-stone-300">{"\u2605".repeat(5 - review.rating)}</span>
                  </span>
                </div>
                <p className="mt-3 whitespace-pre-line text-sm leading-6 text-stone-700">{review.comment}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
