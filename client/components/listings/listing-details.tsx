"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getBusinessIdentity } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { getListing, type PublicListing } from "@/lib/public-api";

const money = (value: number) => `${value.toFixed(2)} BDT`;

export function ListingDetails({ listingId }: { listingId: string }) {
  const [listing, setListing] = useState<PublicListing | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const { data: session, isPending } = authClient.useSession();
  const sessionUserId = session?.user?.id ?? null;
  const [identity, setIdentity] = useState<{ sessionUserId: string; id: string; role: string } | null>(null);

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

  if (state === "loading") return <div role="status" aria-label="Loading listing details" className="grid gap-8 lg:grid-cols-2"><div className="aspect-[4/3] animate-pulse rounded-3xl bg-stone-200"/><div className="space-y-4 py-6"><div className="h-4 w-28 animate-pulse rounded bg-stone-200"/><div className="h-9 w-3/4 animate-pulse rounded bg-stone-200"/><div className="h-5 w-1/3 animate-pulse rounded bg-stone-100"/><div className="h-32 animate-pulse rounded bg-stone-100"/></div></div>;
  if (state === "error" || !listing) return <div role="alert" className="rounded-3xl border border-stone-200 bg-white p-10 text-center"><h1 className="text-2xl font-bold text-stone-900">This listing isn’t available</h1><p className="mt-2 text-stone-600">{error || "It may have been removed or is not publicly available."}</p><Link href="/browse" className="mt-5 inline-flex rounded-full bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white">Back to listings</Link></div>;

  const currentIdentity = sessionUserId && identity?.sessionUserId === sessionUserId ? identity : null;
  const canBuy = !isPending && !!session && !!currentIdentity && (currentIdentity.role === "user" || currentIdentity.role === "seller") && currentIdentity.id !== listing.sellerId;

  return (
    <article className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-14">
      <div className="relative aspect-[4/3] overflow-hidden rounded-[1.75rem] bg-stone-100">
        {listing.images[0] ? <Image src={listing.images[0]} alt={listing.title} fill unoptimized priority sizes="(max-width: 1024px) 100vw, 60vw" className="object-cover"/> : <div className="grid h-full place-items-center text-stone-400">Image unavailable</div>}
      </div>
      <div className="py-2">
        <Link href={`/categories/${listing.category.id}`} className="text-xs font-extrabold uppercase tracking-[0.18em] text-emerald-800 hover:underline">{listing.category.name}</Link>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-stone-900 sm:text-4xl">{listing.title}</h1>
        <p className="mt-4 text-3xl font-black text-emerald-900">{money(listing.price)}</p>
        <p className="mt-2 text-sm font-semibold text-stone-700">
          Seller trust: {listing.sellerTrust.averageRating === null
            ? `New · ${listing.sellerTrust.reviewCount} verified reviews`
            : `${listing.sellerTrust.averageRating.toFixed(1)} / 5 · ${listing.sellerTrust.reviewCount} verified ${listing.sellerTrust.reviewCount === 1 ? "review" : "reviews"}`}
        </p>
        <div className="mt-5 flex flex-wrap gap-2"><span className="rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold capitalize text-amber-900">{listing.condition}</span><span className="rounded-full bg-stone-100 px-3 py-1.5 text-xs font-semibold text-stone-700">{listing.location || "Location not listed"}</span></div>
        <div className="my-7 h-px bg-stone-200"/><h2 className="text-sm font-extrabold uppercase tracking-[0.14em] text-stone-800">About this find</h2><p className="mt-3 whitespace-pre-line leading-7 text-stone-600">{listing.description}</p>
        {canBuy ? (<>
          <Link href={`/dashboard/user/checkout/${listing.id}`} className="mt-8 inline-flex w-full items-center justify-center rounded-full bg-emerald-800 px-6 py-3.5 text-sm font-extrabold text-white transition hover:bg-emerald-900 sm:w-auto">Buy now <span aria-hidden="true" className="ml-2">→</span></Link>
          <p className="mt-3 text-xs leading-5 text-stone-500">Confirm delivery details before continuing to secure payment checkout.</p>
        </>) : (!isPending && !session ? <Link href="/login" className="mt-8 inline-flex w-full items-center justify-center rounded-full border border-emerald-800 px-6 py-3.5 text-sm font-extrabold text-emerald-900 transition hover:bg-emerald-50 sm:w-auto">Sign in to buy</Link> : null)}
      </div>
    </article>
  );
}
