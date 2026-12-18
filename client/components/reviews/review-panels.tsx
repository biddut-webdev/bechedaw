"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { Spinner } from "@/components/feedback/spinner";
import { protectedApi } from "@/lib/protected-api";
import { toast } from "@/lib/toast";

type Review = { id: string; rating: number; comment: string; createdAt: string };
type BuyerReview = Review & { orderId: string; listingId: string; listingTitle: string; sellerName: string };
type AdminReview = Review & {
  orderId: string; listingTitle: string;
  reviewer: { name: string; email: string } | null;
  seller: { name: string; email: string } | null;
};

const inputClass = "mt-1.5 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-normal text-stone-900 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100 disabled:opacity-60";
const primaryButton = "inline-flex items-center justify-center rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:cursor-wait disabled:opacity-60";

function Stars({ rating }: { rating: number }) {
  return <span aria-label={`${rating} out of 5 stars`} className="tracking-tight text-amber-500">{"★".repeat(rating)}<span className="text-stone-300">{"★".repeat(5 - rating)}</span></span>;
}

export function OrderReviewSection({ orderId, review, onSubmitted }: { orderId: string; review: Review | null; onSubmitted: () => void }) {
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const numericRating = Number(rating);
    const trimmed = comment.trim();
    const validation = !Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5
      ? "Choose a rating from 1 to 5."
      : !trimmed
        ? "Review comment is required."
        : trimmed.length > 1000
          ? "Review comment must be 1,000 characters or fewer."
          : "";
    if (validation) {
      setError(validation);
      toast.error(validation);
      return;
    }

    setBusy(true);
    try {
      await protectedApi("/api/reviews", { method: "POST", body: JSON.stringify({ orderId, rating: numericRating, comment: trimmed }) });
      setComment("");
      toast.success("Your review has been submitted.");
      onSubmitted();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Review could not be submitted.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-5 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <h2 className="font-bold text-stone-950">Your review</h2>
      {review ? (
        <div className="mt-3 space-y-2 text-sm">
          <Stars rating={review.rating} />
          <p className="whitespace-pre-line text-stone-700">{review.comment}</p>
          <p className="text-xs text-stone-500">Submitted {new Date(review.createdAt).toLocaleString()}</p>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="mt-3 grid gap-4">
          <label className="block text-sm font-semibold text-stone-800">Rating
            <select value={rating} onChange={(event) => setRating(event.target.value)} disabled={busy} className={`${inputClass} sm:w-56`}>
              {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} — {"★".repeat(value)}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold text-stone-800">Your comment
            <textarea required maxLength={1000} rows={3} value={comment} onChange={(event) => setComment(event.target.value)} disabled={busy} placeholder="Share how the item and delivery were." className={inputClass} />
          </label>
          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <button disabled={busy} className={primaryButton}>
              {busy ? <Spinner label="Submitting review…" className="text-sm font-bold text-white" /> : "Submit review"}
            </button>
            <span className="text-xs text-stone-500">One review is allowed per delivered order.</span>
          </div>
        </form>
      )}
    </section>
  );
}

export function BuyerReviews() {
  const [reviews, setReviews] = useState<BuyerReview[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    protectedApi<{ reviews: BuyerReview[] }>("/api/reviews/mine")
      .then((data) => { if (active) setReviews(data.reviews); })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : "Could not load your reviews.";
        setError(message);
        toast.error(message);
      });
    return () => { active = false; };
  }, []);

  return (
    <main className="mx-auto max-w-5xl px-4 py-7 sm:px-6 lg:px-8">
      <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-800">Buyer workspace</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-stone-950 sm:text-4xl">My reviews</h1>
      <p className="mt-2 text-stone-600">Feedback you have shared for delivered orders.</p>
      {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!reviews && !error && (
        <div role="status" className="mt-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"><Spinner label="Loading your reviews…" /></div>
      )}
      {reviews?.length === 0 && (
        <div className="mt-6 rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
          <h2 className="text-xl font-bold text-stone-900">No reviews yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-stone-600">Reviews become available once an order is marked delivered.</p>
        </div>
      )}
      {!!reviews?.length && (
        <div className="mt-6 grid gap-3">
          {reviews.map((review) => (
            <article key={review.id} className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-bold text-stone-900">{review.listingTitle}</h2>
                  <p className="mt-1 break-all text-xs text-stone-500">Sold by {review.sellerName} · Order {review.orderId}</p>
                </div>
                <Stars rating={review.rating} />
              </div>
              <p className="mt-3 whitespace-pre-line text-sm text-stone-700">{review.comment}</p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3 text-xs text-stone-500">
                <span>{new Date(review.createdAt).toLocaleDateString()}</span>
                <Link href={`/dashboard/user/orders/${encodeURIComponent(review.orderId)}`} className="font-bold text-emerald-800 hover:underline">View order</Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}

export function AdminReviews() {
  const [reviews, setReviews] = useState<AdminReview[] | null>(null);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [removeTarget, setRemoveTarget] = useState<AdminReview | null>(null);

  useEffect(() => {
    let active = true;
    protectedApi<{ reviews: AdminReview[] }>("/api/admin/reviews")
      .then((data) => { if (active) { setReviews(data.reviews); setError(""); } })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : "Could not load reviews.";
        setError(message);
        toast.error(message);
      });
    return () => { active = false; };
  }, [refresh]);

  async function removeConfirmed() {
    if (!removeTarget) return;
    const review = removeTarget;
    setBusyId(review.id);
    setActionError("");
    try {
      await protectedApi(`/api/admin/reviews/${encodeURIComponent(review.id)}`, { method: "DELETE" });
      toast.success("Review removed.");
      setRemoveTarget(null);
      setRefresh((value) => value + 1);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Review could not be removed.";
      setActionError(message);
      toast.error(message);
    } finally {
      setBusyId("");
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
      <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-800">Administration</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-stone-950 sm:text-4xl">Reviews moderation</h1>
      <p className="mt-2 text-stone-600">Review submitted feedback and remove abusive or fraudulent reviews.</p>
      {reviews && <p className="mt-4 text-sm font-semibold text-emerald-900">{reviews.length} review{reviews.length === 1 ? "" : "s"} across the platform</p>}
      {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {actionError && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{actionError}</p>}
      {!reviews && !error && (
        <div role="status" className="mt-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"><Spinner label="Loading reviews…" /></div>
      )}
      {reviews?.length === 0 && (
        <div className="mt-6 rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
          <h2 className="text-xl font-bold text-stone-900">No reviews yet</h2>
          <p className="mt-2 text-sm text-stone-600">No reviews have been submitted yet.</p>
        </div>
      )}
      {!!reviews?.length && (
        <div className="mt-6 grid gap-3">
          {reviews.map((review) => (
            <article key={review.id} className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <h2 className="font-bold text-stone-900">{review.listingTitle}</h2>
                  <p className="mt-1 break-words text-xs text-stone-500">
                    Reviewer: {review.reviewer ? `${review.reviewer.name} (${review.reviewer.email})` : "Unavailable"} · Seller: {review.seller ? `${review.seller.name} (${review.seller.email})` : "Unavailable"}
                  </p>
                </div>
                <Stars rating={review.rating} />
              </div>
              <p className="mt-3 whitespace-pre-line text-sm text-stone-700">{review.comment}</p>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-3 text-xs text-stone-500">
                <span className="break-all">Submitted {new Date(review.createdAt).toLocaleString()} · <Link href={`/dashboard/admin/orders/${encodeURIComponent(review.orderId)}`} className="font-mono font-semibold text-emerald-800 hover:underline">Order {review.orderId}</Link></span>
                <button type="button" disabled={busyId === review.id} onClick={() => setRemoveTarget(review)} className="rounded-xl border border-red-200 px-3 py-2 text-sm font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50">
                  {busyId === review.id ? "Removing…" : "Remove review"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="Remove review?"
        description="This review will no longer appear in buyer history or public testimonials."
        confirmLabel="Remove review"
        busy={Boolean(removeTarget && busyId === removeTarget.id)}
        onConfirm={() => void removeConfirmed()}
        onCancel={() => { if (!busyId) setRemoveTarget(null); }}
      />
    </main>
  );
}
