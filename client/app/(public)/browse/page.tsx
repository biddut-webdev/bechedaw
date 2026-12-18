import type { Metadata } from "next";
import { ListingCollection } from "@/components/listings/listing-collection";

export const metadata: Metadata = { title: "Browse Listings | Bechedaw.com" };

export default async function BrowsePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  return <main className="min-h-[55vh] bg-[#f5f3ed] py-14 sm:py-20"><div className="mx-auto max-w-7xl px-5 sm:px-8"><p className="text-xs font-extrabold uppercase tracking-[0.18em] text-emerald-800">The marketplace</p><h1 className="mt-2 text-4xl font-extrabold tracking-tight text-stone-900">Browse Listings</h1><p className="mt-3 max-w-2xl text-stone-600">Find useful things with more life left in them, shared by people in your community.</p><div className="mt-9"><ListingCollection key={q} query={q} /></div></div></main>;
}
