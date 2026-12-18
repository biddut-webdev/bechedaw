import type { Metadata } from "next";
import Link from "next/link";
import { ListingDetails } from "@/components/listings/listing-details";

export const metadata: Metadata = { title: "Listing Details | Bechedaw.com" };

export default async function ListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <main className="min-h-[55vh] bg-[#f5f3ed] py-10 sm:py-16"><div className="mx-auto max-w-7xl px-5 sm:px-8"><Link href="/browse" className="mb-7 inline-flex text-sm font-bold text-emerald-800 hover:underline">← Back to listings</Link><ListingDetails listingId={id} /></div></main>;
}
