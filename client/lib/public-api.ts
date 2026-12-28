export interface PublicCategory {
  id: string;
  name: string;
  description: string;
  image: string;
}

export interface PublicListingReview {
  id: string;
  rating: number;
  comment: string;
  reviewerName: string;
  createdAt: string;
}

export interface PublicListing {
  id: string;
  title: string;
  description: string;
  price: number;
  sellerId?: string;
  sellerTrust: { averageRating: number | null; reviewCount: number };
  reviews?: PublicListingReview[];
  category: { id: string; name: string };
  condition: string;
  location: string;
  images: string[];
  views: number;
  createdAt: string;
}

export interface ListingPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export type ListingSort = "newest" | "price-asc" | "price-desc" | "views";

export interface ListingSearchOptions {
  q?: string;
  categoryId?: string;
  minPrice?: number;
  maxPrice?: number;
  condition?: string;
  location?: string;
  sort?: ListingSort;
  page?: number;
  limit?: number;
}

export interface PublicTestimonial {
  id: string;
  comment: string;
  rating: number;
  reviewerName: string;
  createdAt: string;
}

const apiOrigin = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000").replace(/\/+$/, "");

export function resolveApiAssetUrl(value: string): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(trimmed) || trimmed.startsWith("data:") || trimmed.startsWith("blob:")) return trimmed;
  return `${apiOrigin}${trimmed.startsWith("/") ? trimmed : `/${trimmed}`}`;
}

export function resolveListingImageUrl(images: unknown, index = 0): string {
  if (!Array.isArray(images) || !Number.isInteger(index) || index < 0) return "";
  const image = images[index];
  return typeof image === "string" ? resolveApiAssetUrl(image) : "";
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${apiOrigin}${path}`, { cache: "no-store" });
  if (!response.ok) {
    const result = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(result?.error ?? "We couldn't load this right now. Please try again.");
  }
  return response.json() as Promise<T>;
}

export function getFeaturedListings() {
  return getJson<{ listings: PublicListing[] }>("/api/listings/featured?limit=6");
}

export function getListings(options: ListingSearchOptions = {}) {
  const query = new URLSearchParams();
  if (options.q?.trim()) query.set("q", options.q.trim());
  if (options.categoryId) query.set("categoryId", options.categoryId);
  if (options.minPrice !== undefined && Number.isFinite(options.minPrice)) query.set("minPrice", String(options.minPrice));
  if (options.maxPrice !== undefined && Number.isFinite(options.maxPrice)) query.set("maxPrice", String(options.maxPrice));
  if (options.condition) query.set("condition", options.condition);
  if (options.location?.trim()) query.set("location", options.location.trim());
  if (options.sort) query.set("sort", options.sort);
  if (options.page) query.set("page", String(options.page));
  if (options.limit) query.set("limit", String(options.limit));
  const suffix = query.size ? `?${query.toString()}` : "";
  return getJson<{ listings: PublicListing[]; pagination: ListingPagination }>(`/api/listings${suffix}`);
}

export function getListing(id: string) {
  return getJson<{ listing: PublicListing }>(`/api/listings/${encodeURIComponent(id)}`);
}

export function getCategories() {
  return getJson<{ categories: PublicCategory[] }>("/api/categories");
}

export function getCategory(id: string) {
  return getJson<{ category: PublicCategory }>(`/api/categories/${encodeURIComponent(id)}`);
}

export function getTestimonials() {
  return getJson<{ testimonials: PublicTestimonial[] }>("/api/reviews/testimonials");
}

export interface AssistantHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AssistantReply {
  reply: string;
  listings: PublicListing[];
}

export async function askAssistant(payload: { message: string; history: AssistantHistoryMessage[] }): Promise<AssistantReply> {
  let response: Response;
  try {
    response = await fetch(`${apiOrigin}/api/assistant/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
  } catch {
    throw new Error("Bechedaw Assistant is unavailable right now. Please check your connection and try again.");
  }
  const result = (await response.json().catch(() => null)) as (Partial<AssistantReply> & { error?: string }) | null;
  if (!response.ok) {
    throw new Error(result?.error ?? "Bechedaw Assistant is having trouble responding right now. Please try again in a moment.");
  }
  if (!result || typeof result.reply !== "string") {
    throw new Error("Bechedaw Assistant returned an unexpected response. Please try again.");
  }
  return { reply: result.reply, listings: Array.isArray(result.listings) ? result.listings : [] };
}
