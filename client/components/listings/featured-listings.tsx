"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getFeaturedListings, type PublicListing } from "@/lib/public-api";
import { ListingCard, ListingCardSkeleton } from "./listing-card";

type LoadState = "loading" | "ready" | "empty" | "error";

export function FeaturedListings() {
  const [listings, setListings] = useState<PublicListing[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getFeaturedListings()
      .then(({ listings: results }) => {
        if (!active) return;
        setListings(results);
        setState(results.length ? "ready" : "empty");
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Featured listings are unavailable right now.");
        setState("error");
      });
    return () => { active = false; };
  }, [attempt]);

  return (
    <section id="featured" className="scroll-mt-24 bg-[#f5f3ed] py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div><p className="text-xs font-extrabold uppercase tracking-[0.2em] text-emerald-800">Good finds, ready for a new home</p><h2 className="mt-3 text-3xl font-extrabold tracking-tight text-stone-900 sm:text-4xl">Featured finds</h2><p className="mt-3 max-w-xl text-stone-600">Thoughtfully chosen pre-loved pieces, shared by sellers in the community.</p></div>
          <Link href="/browse" className="w-fit rounded-full border border-stone-300 px-5 py-2.5 text-sm font-bold text-stone-800 transition hover:border-emerald-800 hover:text-emerald-900">Explore all listings <span aria-hidden="true">→</span></Link>
        </div>

        {state === "loading" && <div role="status" aria-label="Loading featured listings" className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 3 }, (_, index) => <ListingCardSkeleton key={index} />)}</div>}
        {state === "ready" && <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{listings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}</div>}
        {state === "empty" && <div className="mt-10 rounded-3xl border border-dashed border-stone-300 bg-white/70 px-6 py-14 text-center"><span className="text-3xl" aria-hidden="true">✳</span><h3 className="mt-3 text-lg font-bold text-stone-900">The next great find is on its way</h3><p className="mt-2 text-sm text-stone-600">There aren’t any featured listings just yet. Take a look around the marketplace.</p><Link href="/browse" className="mt-5 inline-flex rounded-full bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-900">Browse listings</Link></div>}
        {state === "error" && <div role="alert" className="mt-10 rounded-2xl border border-red-200 bg-red-50 p-6 text-center"><p className="font-semibold text-red-900">{error}</p><button type="button" onClick={() => { setError(""); setState("loading"); setAttempt((value) => value + 1); }} className="mt-4 rounded-full border border-red-300 px-4 py-2 text-sm font-bold text-red-900 hover:bg-white">Try again</button></div>}
      </div>
    </section>
  );
}
