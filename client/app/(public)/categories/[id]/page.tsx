import type { Metadata } from "next";
import Link from "next/link";
import { ListingCollection } from "@/components/listings/listing-collection";

export const metadata: Metadata = { title: "Category Listings | Bechedaw.com" };

export default async function CategoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <main className="min-h-[55vh] bg-[#f5f3ed] py-12 sm:py-16"><div className="mx-auto max-w-7xl px-5 sm:px-8"><Link href="/categories" className="mb-7 inline-flex text-sm font-bold text-emerald-800 hover:underline">← All categories</Link><ListingCollection key={id} categoryId={id} /></div></main>;
}
