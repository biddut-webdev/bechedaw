"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ListingImage } from "@/components/listings/listing-image";
import { getCategories, type PublicCategory } from "@/lib/public-api";

export function CategoryIndex() {
  const [categories, setCategories] = useState<PublicCategory[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getCategories().then(({ categories: result }) => { if (active) setCategories(result); })
      .catch((cause: unknown) => { if (active) { setCategories([]); setError(cause instanceof Error ? cause.message : "Categories could not be loaded."); } });
    return () => { active = false; };
  }, []);

  if (categories === null) return <div role="status" aria-label="Loading categories" className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{Array.from({ length: 8 }, (_, index) => <div key={index} className="h-48 animate-pulse rounded-3xl bg-stone-200" />)}</div>;
  if (!categories.length) return <div className="rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-16 text-center"><h2 className="text-xl font-bold text-stone-900">{error ? "Categories are taking a little break" : "Categories are coming soon"}</h2><p className="mt-2 text-sm text-stone-600">{error || "Browse current approved listings while the marketplace grows."}</p><Link href="/browse" className="mt-5 inline-flex rounded-full bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white">Browse listings</Link></div>;

  return <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{categories.map((category) => {
    const trimmedImage = typeof category.image === "string" ? category.image.trim() : "";
    const image = trimmedImage && !/\s/.test(trimmedImage) ? trimmedImage : "";
    return <Link key={category.id} href={`/categories/${category.id}`} className="group overflow-hidden rounded-3xl border border-stone-200 bg-white transition hover:-translate-y-1 hover:shadow-lg"><div className="relative h-36 overflow-hidden bg-emerald-50"><ListingImage src={image} alt={`${category.name} category`} fill sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw" className="object-cover transition duration-500 group-hover:scale-105" fallbackLabel={category.name.charAt(0).toUpperCase()} fallbackClassName="grid h-full w-full place-items-center bg-emerald-50 text-4xl font-black text-emerald-800" /></div><div className="p-5"><h2 className="font-bold text-stone-900 group-hover:text-emerald-800">{category.name}<span aria-hidden="true" className="ml-2">↗</span></h2>{category.description && <p className="mt-2 line-clamp-2 text-sm leading-5 text-stone-600">{category.description}</p>}</div></Link>;
  })}</div>;
}
