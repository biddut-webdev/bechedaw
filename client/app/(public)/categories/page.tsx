import type { Metadata } from "next";
import { CategoryIndex } from "@/components/categories/category-index";

export const metadata: Metadata = { title: "Categories | Bechedaw.com" };

export default function CategoriesPage() {
  return <main className="min-h-[55vh] bg-[#f5f3ed] py-14 sm:py-20"><div className="mx-auto max-w-7xl px-5 sm:px-8"><p className="text-xs font-extrabold uppercase tracking-[0.18em] text-emerald-800">Find your corner</p><h1 className="mt-2 text-4xl font-extrabold tracking-tight text-stone-900">Categories</h1><p className="mt-3 max-w-2xl text-stone-600">Explore active categories in the marketplace.</p><div className="mt-9"><CategoryIndex /></div></div></main>;
}
