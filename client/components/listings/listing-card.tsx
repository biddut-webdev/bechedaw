import Image from "next/image";
import Link from "next/link";
import type { PublicListing } from "@/lib/public-api";

const money = (value: number) => `${value.toFixed(2)} BDT`;

export function ListingCard({ listing }: { listing: PublicListing }) {
  return (
    <article className="group h-full overflow-hidden rounded-[1.35rem] border border-stone-200/80 bg-white shadow-[0_5px_25px_rgba(42,52,43,0.045)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_16px_40px_rgba(42,52,43,0.12)]">
      <Link href={`/listings/${listing.id}`} className="flex h-full flex-col" aria-label={`View details for ${listing.title}`}>
        <div className="relative aspect-[4/3] overflow-hidden bg-stone-100">
          {listing.images[0] ? (
            <Image src={listing.images[0]} alt={listing.title} fill unoptimized sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" className="object-cover transition duration-500 group-hover:scale-[1.04]" />
          ) : <div className="grid h-full place-items-center text-sm font-medium text-stone-400">Image unavailable</div>}
          <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-[11px] font-bold capitalize tracking-wide text-stone-700 shadow-sm">{listing.condition}</span>
        </div>
        <div className="flex flex-1 flex-col p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-800">{listing.category.name}</p>
              <h3 className="mt-2 truncate text-lg font-bold text-stone-900 group-hover:text-emerald-900">{listing.title}</h3>
            </div>
            <p className="shrink-0 text-lg font-extrabold text-stone-900">{money(listing.price)}</p>
          </div>
          <p className="mt-2 line-clamp-2 min-h-10 text-sm leading-5 text-stone-600">{listing.description}</p>
          <div className="mt-auto flex items-center justify-between border-t border-stone-100 pt-4">
            <span className="flex min-w-0 items-center gap-1.5 truncate text-xs font-medium text-stone-500"><svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M16 8.3c0 4.2-6 9-6 9s-6-4.8-6-9a6 6 0 1 1 12 0Z"/><circle cx="10" cy="8" r="2"/></svg>{listing.location || "Location not listed"}</span>
            <span className="shrink-0 text-sm font-bold text-emerald-800">View details <span aria-hidden="true">↗</span></span>
          </div>
        </div>
      </Link>
    </article>
  );
}

export function ListingCardSkeleton() {
  return <div aria-hidden="true" className="overflow-hidden rounded-[1.35rem] border border-stone-200 bg-white"><div className="aspect-[4/3] animate-pulse bg-stone-200" /><div className="space-y-3 p-5"><div className="h-3 w-24 animate-pulse rounded bg-stone-200" /><div className="h-5 w-3/4 animate-pulse rounded bg-stone-200" /><div className="h-4 w-full animate-pulse rounded bg-stone-100" /><div className="h-4 w-1/2 animate-pulse rounded bg-stone-100" /></div></div>;
}
