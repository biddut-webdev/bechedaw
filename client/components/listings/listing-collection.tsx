"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "@/lib/toast";
import {
  getCategories,
  getCategory,
  getListings,
  type ListingPagination,
  type ListingSort,
  type PublicCategory,
  type PublicListing,
} from "@/lib/public-api";
import { ListingCard, ListingCardSkeleton } from "./listing-card";

type ListingCollectionProps = { query?: string; categoryId?: string };

type FilterDraft = {
  q: string;
  categoryId: string;
  minPrice: string;
  maxPrice: string;
  condition: string;
  location: string;
  sort: ListingSort;
};

type AppliedFilters = FilterDraft & { page: number; limit: number };

const conditions = [
  ["new", "New"],
  ["like-new", "Like new"],
  ["used", "Used"],
  ["refurbished", "Refurbished"],
];

const sortOptions: Array<{ value: ListingSort; label: string }> = [
  { value: "newest", label: "Newest first" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
  { value: "views", label: "Most viewed" },
];

function parsePrice(value: string, label: string): { value?: number; error?: string } {
  const trimmed = value.trim();
  if (!trimmed) return {};
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return { error: `${label} must be a non-negative number.` };
  return { value: parsed };
}

function paginationPages(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const pages = new Set<number>([1, total, current - 1, current, current + 1]);
  const valid = [...pages].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b);
  const result: Array<number | "ellipsis"> = [];
  valid.forEach((page, index) => {
    if (index > 0 && page - valid[index - 1] > 1) result.push("ellipsis");
    result.push(page);
  });
  return result;
}

export function ListingCollection({ query = "", categoryId }: ListingCollectionProps) {
  const initialDraft: FilterDraft = {
    q: query,
    categoryId: categoryId ?? "",
    minPrice: "",
    maxPrice: "",
    condition: "",
    location: "",
    sort: "newest",
  };
  const [draft, setDraft] = useState<FilterDraft>(initialDraft);
  const [applied, setApplied] = useState<AppliedFilters>({ ...initialDraft, page: 1, limit: 9 });
  const [filterError, setFilterError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [categories, setCategories] = useState<PublicCategory[]>([]);
  const [result, setResult] = useState<{
    key: string;
    listings: PublicListing[];
    pagination: ListingPagination;
    category: PublicCategory | null;
    error: string;
    state: "ready" | "empty" | "error";
  } | null>(null);

  useEffect(() => {
    let active = true;
    getCategories()
      .then(({ categories: rows }) => { if (active) setCategories(rows); })
      .catch(() => { if (active) setCategories([]); });
    return () => { active = false; };
  }, []);

  const effectiveCategoryId = categoryId ?? applied.categoryId;
  const requestKey = [
    effectiveCategoryId,
    applied.q,
    applied.minPrice,
    applied.maxPrice,
    applied.condition,
    applied.location,
    applied.sort,
    applied.page,
    applied.limit,
    attempt,
  ].join("\u0000");

  useEffect(() => {
    let active = true;
    const min = parsePrice(applied.minPrice, "Minimum price").value;
    const max = parsePrice(applied.maxPrice, "Maximum price").value;
    Promise.all([
      getListings({
        q: applied.q || undefined,
        categoryId: effectiveCategoryId || undefined,
        minPrice: min,
        maxPrice: max,
        condition: applied.condition || undefined,
        location: applied.location || undefined,
        sort: applied.sort,
        page: applied.page,
        limit: applied.limit,
      }),
      effectiveCategoryId ? getCategory(effectiveCategoryId).then(({ category }) => category) : Promise.resolve(null),
    ])
      .then(([results, selectedCategory]) => {
        if (!active) return;
        const pagination = results.pagination ?? {
          page: applied.page,
          limit: applied.limit,
          total: results.listings.length,
          totalPages: results.listings.length ? 1 : 0,
          hasNextPage: false,
          hasPreviousPage: false,
        };
        setResult({
          key: requestKey,
          listings: results.listings,
          pagination,
          category: selectedCategory,
          error: "",
          state: results.listings.length ? "ready" : "empty",
        });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : "Listings are unavailable right now.";
        setResult({
          key: requestKey,
          listings: [],
          pagination: { page: applied.page, limit: applied.limit, total: 0, totalPages: 0, hasNextPage: false, hasPreviousPage: false },
          category: null,
          error: message,
          state: "error",
        });
        toast.error(message);
      });
    return () => { active = false; };
  }, [applied, attempt, effectiveCategoryId, requestKey]);

  const currentResult = result?.key === requestKey ? result : null;
  const state = currentResult?.state ?? "loading";
  const category = currentResult?.category ?? null;
  const hasActiveFilters = Boolean(applied.q || applied.minPrice || applied.maxPrice || applied.condition || applied.location || effectiveCategoryId);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const min = parsePrice(draft.minPrice, "Minimum price");
    if (min.error) { setFilterError(min.error); toast.error(min.error); return; }
    const max = parsePrice(draft.maxPrice, "Maximum price");
    if (max.error) { setFilterError(max.error); toast.error(max.error); return; }
    if (min.value !== undefined && max.value !== undefined && min.value > max.value) {
      const message = "Minimum price cannot be greater than maximum price.";
      setFilterError(message);
      toast.error(message);
      return;
    }
    setFilterError("");
    setApplied({
      q: draft.q.trim(),
      categoryId: categoryId ?? draft.categoryId,
      minPrice: draft.minPrice.trim(),
      maxPrice: draft.maxPrice.trim(),
      condition: draft.condition,
      location: draft.location.trim(),
      sort: draft.sort,
      page: 1,
      limit: applied.limit,
    });
  }

  function changeSort(value: ListingSort) {
    setDraft((current) => ({ ...current, sort: value }));
    setApplied((current) => ({ ...current, sort: value, page: 1 }));
  }

  function clearFilters() {
    const cleared: FilterDraft = {
      q: "",
      categoryId: categoryId ?? "",
      minPrice: "",
      maxPrice: "",
      condition: "",
      location: "",
      sort: "newest",
    };
    setDraft(cleared);
    setApplied({ ...cleared, page: 1, limit: applied.limit });
    setFilterError("");
  }

  const inputClass = "mt-1.5 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-normal text-stone-900 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100";

  return (
    <>
      {category && (
        <div className="mb-8">
          <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-emerald-800">Category</p>
          <h1 className="mt-2 text-3xl font-extrabold text-stone-900 sm:text-4xl">{category.name}</h1>
          {category.description && <p className="mt-2 max-w-2xl text-stone-600">{category.description}</p>}
        </div>
      )}
      {query && applied.q === query && (
        <p className="mb-6 text-sm text-stone-600">
          Showing approved listings matching <strong className="text-stone-900">“{applied.q}”</strong>
        </p>
      )}

      <form onSubmit={applyFilters} noValidate aria-label="Search and filter listings" className="mb-8 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-sm font-semibold text-stone-800">
            Search listings
            <input value={draft.q} onChange={(event) => setDraft({ ...draft, q: event.target.value })} placeholder="Title or description" maxLength={100} className={inputClass} />
          </label>
          {!categoryId && (
            <label className="block text-sm font-semibold text-stone-800">
              Category
              <select value={draft.categoryId} onChange={(event) => setDraft({ ...draft, categoryId: event.target.value })} className={inputClass}>
                <option value="">All categories</option>
                {categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
          )}
          <label className="block text-sm font-semibold text-stone-800">
            Condition
            <select value={draft.condition} onChange={(event) => setDraft({ ...draft, condition: event.target.value })} className={inputClass}>
              <option value="">Any condition</option>
              {conditions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold text-stone-800">
            Location
            <input value={draft.location} onChange={(event) => setDraft({ ...draft, location: event.target.value })} placeholder="e.g. Dhaka" maxLength={100} className={inputClass} />
          </label>
          <label className="block text-sm font-semibold text-stone-800">
            Minimum price (BDT)
            <input value={draft.minPrice} onChange={(event) => setDraft({ ...draft, minPrice: event.target.value })} inputMode="decimal" placeholder="0" className={inputClass} />
          </label>
          <label className="block text-sm font-semibold text-stone-800">
            Maximum price (BDT)
            <input value={draft.maxPrice} onChange={(event) => setDraft({ ...draft, maxPrice: event.target.value })} inputMode="decimal" placeholder="Any" className={inputClass} />
          </label>
          <label className="block text-sm font-semibold text-stone-800">
            Sort by
            <select value={draft.sort} onChange={(event) => changeSort(event.target.value as ListingSort)} className={inputClass}>
              {sortOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
        </div>
        {filterError && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">{filterError}</p>}
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button type="submit" className="rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900">Apply filters</button>
          <button type="button" onClick={clearFilters} className="rounded-xl border border-stone-300 bg-white px-5 py-2.5 text-sm font-bold text-stone-800 transition hover:bg-stone-50">Clear filters</button>
        </div>
      </form>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-sm text-stone-600">
        {state === "loading" ? (
          <p role="status" className="animate-pulse">Loading listings…</p>
        ) : currentResult ? (
          <p>
            <strong className="text-stone-900">{currentResult.pagination.total}</strong> listing{currentResult.pagination.total === 1 ? "" : "s"} found
            {hasActiveFilters ? " with your current filters" : ""}
          </p>
        ) : null}
        {state === "ready" && currentResult && currentResult.pagination.totalPages > 1 && (
          <p>Page {currentResult.pagination.page} of {currentResult.pagination.totalPages}</p>
        )}
      </div>

      {state === "loading" && (
        <div role="status" aria-label="Loading listings" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => <ListingCardSkeleton key={index} />)}
        </div>
      )}
      {state === "ready" && currentResult && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {currentResult.listings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
        </div>
      )}
      {state === "empty" && (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-16 text-center">
          <span aria-hidden="true" className="text-3xl">⌕</span>
          <h2 className="mt-4 text-xl font-bold text-stone-900">No listings found</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-stone-600">
            {hasActiveFilters
              ? "No approved listings match these search filters. Try adjusting or clearing your filters."
              : "There are no approved listings to show here yet. Check back soon."}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {hasActiveFilters && (
              <button type="button" onClick={clearFilters} className="rounded-full bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-900">Clear filters</button>
            )}
            <Link href="/browse" className="rounded-full border border-stone-300 bg-white px-5 py-2.5 text-sm font-bold text-stone-800 transition hover:border-emerald-700 hover:text-emerald-900">Browse all listings</Link>
          </div>
        </div>
      )}
      {state === "error" && currentResult && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900">
          <p className="font-semibold">{currentResult.error}</p>
          <p className="mt-1 text-sm">Please try again. Your filters are still selected.</p>
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            className="mt-4 rounded-xl border border-red-300 bg-white px-4 py-2 text-sm font-bold text-red-900 transition hover:bg-red-100"
          >
            Try again
          </button>
        </div>
      )}

      {state === "ready" && currentResult && currentResult.pagination.totalPages > 1 && (
        <nav aria-label="Listing pagination" className="mt-9 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={!currentResult.pagination.hasPreviousPage}
            onClick={() => setApplied((current) => ({ ...current, page: Math.max(1, current.page - 1) }))}
            className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-bold text-stone-800 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            ← Previous
          </button>
          {paginationPages(currentResult.pagination.page, currentResult.pagination.totalPages).map((page, index) =>
            page === "ellipsis" ? (
              <span key={`ellipsis-${index}`} className="px-1 text-stone-500" aria-hidden="true">…</span>
            ) : (
              <button
                key={page}
                type="button"
                aria-current={page === currentResult.pagination.page ? "page" : undefined}
                onClick={() => setApplied((current) => ({ ...current, page }))}
                className={`min-w-10 rounded-xl border px-3 py-2 text-sm font-bold transition ${
                  page === currentResult.pagination.page
                    ? "border-emerald-800 bg-emerald-800 text-white"
                    : "border-stone-300 bg-white text-stone-800 hover:bg-stone-50"
                }`}
              >
                {page}
              </button>
            ),
          )}
          <button
            type="button"
            disabled={!currentResult.pagination.hasNextPage}
            onClick={() => setApplied((current) => ({ ...current, page: current.page + 1 }))}
            className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-bold text-stone-800 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next →
          </button>
        </nav>
      )}
    </>
  );
}
