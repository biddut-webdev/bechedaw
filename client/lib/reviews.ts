export type SellerTrustSummary = { averageRating: number | null; reviewCount: number };

export type ReviewSubmissionValidation =
  | { ok: true; rating: number; comment: string }
  | { ok: false; error: string };

export function validateReviewInput(rating: string, comment: string): ReviewSubmissionValidation {
  const numericRating = Number(rating);
  const trimmed = comment.trim();
  if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
    return { ok: false, error: "Choose a rating from 1 to 5." };
  }
  if (!trimmed) return { ok: false, error: "Review comment is required." };
  if (trimmed.length > 1000) return { ok: false, error: "Review comment must be 1,000 characters or fewer." };
  return { ok: true, rating: numericRating, comment: trimmed };
}

export function formatSellerTrust(trust: SellerTrustSummary): string {
  const count = trust.reviewCount;
  const label = `${count} verified ${count === 1 ? "review" : "reviews"}`;
  if (trust.averageRating === null) return `New \u00b7 ${label}`;
  return `${trust.averageRating.toFixed(1)} / 5 \u00b7 ${label}`;
}
