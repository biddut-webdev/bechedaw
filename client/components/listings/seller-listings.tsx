"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { Spinner } from "@/components/feedback/spinner";
import { ListingImage } from "@/components/listings/listing-image";
import { protectedApi } from "@/lib/protected-api";
import { toast } from "@/lib/toast";

type Listing = { id: string; title: string; description: string; price: number; categoryId: string; condition: string; location: string; images: string[]; status: string; views: number; createdAt: string };
type Category = { id: string; name: string };
type ListingFormValues = { title: string; description: string; categoryId: string; condition: string; price: string; location: string };

const conditions = ["new", "like-new", "used", "refurbished"];
const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const inputClass = "mt-1.5 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-normal text-stone-900 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100 disabled:opacity-60";

const statusTone: Record<string, string> = {
  approved: "bg-emerald-50 text-emerald-800",
  active: "bg-emerald-50 text-emerald-800",
  pending: "bg-amber-50 text-amber-800",
  rejected: "bg-red-50 text-red-700",
  sold: "bg-sky-50 text-sky-800",
};

export function SellerListings() {
  const [listings, setListings] = useState<Listing[] | null>(null);
  const [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Listing | null>(null);
  const [deleting, setDeleting] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const data = await protectedApi<{ listings: Listing[] }>("/api/listings/seller");
      setListings(data.listings);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not load listings.";
      setError(message);
      setListings([]);
      toast.error(message);
    }
  }, []);

  useEffect(() => {
    let active = true;
    protectedApi<{ listings: Listing[] }>("/api/listings/seller")
      .then((data) => { if (active) setListings(data.listings); })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : "Could not load listings.";
        setError(message);
        setListings([]);
        toast.error(message);
      });
    return () => { active = false; };
  }, []);

  async function removeConfirmed() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError("");
    try {
      await protectedApi(`/api/listings/${encodeURIComponent(deleteTarget.id)}`, { method: "DELETE" });
      toast.success(`"${deleteTarget.title}" was deleted.`);
      setDeleteTarget(null);
      await refresh();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not delete listing.";
      setError(message);
      toast.error(message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="mx-auto min-h-[60vh] max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-800">Seller workspace</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-stone-950 sm:text-4xl">Your listings</h1>
          <p className="mt-2 max-w-2xl text-stone-600">Listings remain private until an administrator approves them.</p>
        </div>
        <Link href="/dashboard/seller/listings/create" className="rounded-xl bg-emerald-800 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900">
          Create listing
        </Link>
      </div>

      {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}

      {!listings && (
        <div role="status" className="mt-7 rounded-2xl border border-stone-200 bg-white p-6">
          <Spinner label="Loading your listings…" />
        </div>
      )}

      {listings?.length === 0 && (
        <div className="mt-7 rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
          <h2 className="text-xl font-bold text-stone-900">You have no listings yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-stone-600">Create your first listing to send it to an administrator for approval.</p>
          <Link href="/dashboard/seller/listings/create" className="mt-5 inline-flex rounded-full bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-900">
            Create your first listing
          </Link>
        </div>
      )}

      {!!listings?.length && (
        <div className="mt-7 overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm">
          <table className="w-full min-w-[780px] text-left text-sm">
            <caption className="sr-only">Your listings with price, status, views, and created date</caption>
            <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th scope="col" className="px-4 py-3">Title</th>
                <th scope="col" className="px-4 py-3">Price</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">Views</th>
                <th scope="col" className="px-4 py-3">Created</th>
                <th scope="col" className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {listings.map((listing) => (
                <tr key={listing.id} className="align-middle transition hover:bg-stone-50/60">
                  <td className="px-4 py-3.5 font-semibold text-stone-900">{listing.title}</td>
                  <td className="px-4 py-3.5 tabular-nums text-stone-800">{listing.price.toFixed(2)} BDT</td>
                  <td className="px-4 py-3.5">
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold capitalize ${statusTone[listing.status] ?? "bg-stone-100 text-stone-700"}`}>{listing.status}</span>
                  </td>
                  <td className="px-4 py-3.5 tabular-nums text-stone-700">{listing.views ?? 0}</td>
                  <td className="px-4 py-3.5 text-stone-600">{new Date(listing.createdAt).toLocaleDateString()}</td>
                  <td className="px-4 py-3.5">
                    <div className="flex flex-wrap gap-3">
                      <Link className="font-bold text-emerald-800 hover:underline" href={`/dashboard/seller/listings/${listing.id}/edit`}>Edit</Link>
                      <button type="button" className="font-bold text-red-700 hover:underline" onClick={() => setDeleteTarget(listing)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete listing?"
        description={deleteTarget ? `"${deleteTarget.title}" will be removed from your listings. Existing order records will remain.` : ""}
        confirmLabel="Delete listing"
        busy={deleting}
        onConfirm={() => void removeConfirmed()}
        onCancel={() => { if (!deleting) setDeleteTarget(null); }}
      />
    </main>
  );
}

function validateListing(values: ListingFormValues, categories: Category[], retainedImages: number, files: File[]): string {
  if (!values.title.trim()) return "Title is required.";
  if (!values.description.trim()) return "Description is required.";
  if (!values.categoryId.trim()) return "Choose a category.";
  if (!categories.some((category) => category.id === values.categoryId)) return "Choose an active category.";
  if (!conditions.includes(values.condition)) return "Choose a valid condition.";
  if (!values.location.trim()) return "Location is required.";
  if (!values.price.trim() || !Number.isFinite(Number(values.price)) || Number(values.price) < 0) return "Price must be a non-negative number.";
  if (retainedImages + files.length === 0) return "Add at least one listing image.";
  if (files.some((file) => !allowedImageTypes.has(file.type))) return "Images must be JPEG, PNG, or WebP files.";
  return "";
}

export function ListingForm({ listingId }: { listingId?: string }) {
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [listing, setListing] = useState<Listing | null>(null);
  const [listingImages, setListingImages] = useState<string[]>([]);
  const [values, setValues] = useState<ListingFormValues>({ title: "", description: "", categoryId: "", condition: "used", price: "", location: "" });
  const [existingImages, setExistingImages] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      protectedApi<{ categories: Category[] }>("/api/categories"),
      listingId ? protectedApi<{ listing: Listing }>(`/api/listings/${encodeURIComponent(listingId)}/seller`) : Promise.resolve(null),
    ]).then(([categoryResult, listingResult]) => {
      if (!active) return;
      setCategories(categoryResult.categories);
      if (listingResult) {
        setListing(listingResult.listing);
        setValues({
          title: listingResult.listing.title,
          description: listingResult.listing.description,
          categoryId: listingResult.listing.categoryId,
          condition: listingResult.listing.condition,
          price: String(listingResult.listing.price),
          location: listingResult.listing.location,
        });
        setListingImages(listingResult.listing.images);
        setExistingImages(listingResult.listing.images);
      }
      setLoading(false);
    }).catch((cause: unknown) => {
      if (!active) return;
      setError(cause instanceof Error ? cause.message : "Could not load the listing form.");
      setLoading(false);
    });
    return () => { active = false; };
  }, [listingId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const validation = validateListing(values, categories, existingImages.length, files);
    if (validation) {
      setError(validation);
      toast.error(validation);
      return;
    }

    setBusy(true);
    try {
      const images = await Promise.all(files.map(async (file) => ({ contentType: file.type, contentBase64: await toBase64(file) })));
      const body = { ...values, title: values.title.trim(), description: values.description.trim(), location: values.location.trim(), price: Number(values.price), images, existingImages };
      await protectedApi<{ listing: Listing }>(listingId ? `/api/listings/${encodeURIComponent(listingId)}` : "/api/listings", {
        method: listingId ? "PATCH" : "POST",
        body: JSON.stringify(body),
      });
      toast.success(listingId ? "Listing updated." : "Listing submitted for approval.");
      router.push("/dashboard/seller/listings");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not save listing.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div role="status" className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <Spinner label="Loading listing form…" />
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <Link href="/dashboard/seller/listings" className="text-sm font-bold text-emerald-800 hover:underline">← Your listings</Link>
      <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-stone-950">{listingId ? "Edit listing" : "Create a listing"}</h1>
      <p className="mt-2 text-sm text-stone-600">
        {listingId ? "Update the details below. Editing does not change moderation status." : "New listings are submitted for administrator approval before appearing publicly."}
      </p>
      {listing?.status && <p className="mt-2 text-sm text-stone-600">Current status: <span className="font-bold capitalize">{listing.status}</span>.</p>}

      <form onSubmit={submit} noValidate className="mt-6 space-y-5 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}

        <Field label="Title">
          <input required value={values.title} onChange={(event) => setValues({ ...values, title: event.target.value })} disabled={busy} className={inputClass} />
        </Field>
        <Field label="Description">
          <textarea required rows={5} value={values.description} onChange={(event) => setValues({ ...values, description: event.target.value })} disabled={busy} className={inputClass} />
        </Field>
        <Field label="Category">
          <select required value={values.categoryId} onChange={(event) => setValues({ ...values, categoryId: event.target.value })} disabled={busy} className={inputClass}>
            <option value="">Choose category</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Condition">
            <select value={values.condition} onChange={(event) => setValues({ ...values, condition: event.target.value })} disabled={busy} className={inputClass}>
              {conditions.map((condition) => <option key={condition} value={condition}>{condition}</option>)}
            </select>
          </Field>
          <Field label="Price (BDT)">
            <input required type="number" min="0" step="0.01" inputMode="decimal" value={values.price} onChange={(event) => setValues({ ...values, price: event.target.value })} disabled={busy} className={inputClass} />
          </Field>
        </div>
        <Field label="Location">
          <input required value={values.location} onChange={(event) => setValues({ ...values, location: event.target.value })} disabled={busy} className={inputClass} />
        </Field>

        {listingImages.length > 0 && (
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-stone-800">Existing images (uncheck to remove)</legend>
            <div className="flex flex-wrap gap-3">
              {listingImages.map((image) => (
                <label key={image} className="flex items-center gap-2 rounded-xl border border-stone-200 p-2 text-sm">
                  <input
                    type="checkbox"
                    checked={existingImages.includes(image)}
                    onChange={(event) => setExistingImages((items) => event.target.checked ? [...items, image] : items.filter((value) => value !== image))}
                    disabled={busy}
                  />
                  <ListingImage
                    src={image}
                    alt="Listing image"
                    width={64}
                    height={64}
                    className="h-16 w-16 rounded-lg object-cover"
                    fallbackClassName="grid h-16 w-16 place-items-center rounded-lg bg-stone-100 px-1 text-center text-[10px] font-medium text-stone-400"
                    fallbackLabel="No image"
                  />
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <Field label="Images">
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => setFiles(Array.from(event.target.files ?? []))} disabled={busy} className={inputClass} />
          <span className="mt-1 block text-xs font-normal text-stone-500">JPEG, PNG, or WebP. Select files to upload{listingId ? " additional images" : ""}; at least one image is required.</span>
          {files.length > 0 && <span className="mt-1 block text-xs font-normal text-stone-600">{files.length} new file{files.length === 1 ? "" : "s"} selected: {files.map((file) => file.name).join(", ")}</span>}
        </Field>

        <div className="flex flex-wrap items-center gap-3">
          <button disabled={busy} className="inline-flex items-center justify-center rounded-xl bg-emerald-800 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:cursor-wait disabled:opacity-60">
            {busy ? <Spinner label="Saving…" className="text-sm font-bold text-white" /> : listingId ? "Save changes" : "Submit for approval"}
          </button>
          <Link href="/dashboard/seller/listings" className="rounded-xl border border-stone-300 bg-white px-5 py-3 text-sm font-bold text-stone-800 transition hover:bg-stone-50">Cancel</Link>
        </div>
      </form>
    </main>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-sm font-semibold text-stone-800">{label}{children}</label>;
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read selected image."));
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result.slice(reader.result.indexOf(",") + 1)) : reject(new Error("Could not read selected image."));
    reader.readAsDataURL(file);
  });
}
