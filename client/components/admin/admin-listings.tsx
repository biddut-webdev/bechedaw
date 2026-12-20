"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { Spinner } from "@/components/feedback/spinner";
import { protectedApi } from "@/lib/protected-api";
import { toast } from "@/lib/toast";

type Row = { id: string; title: string; description: string; price: number; status: string; isFeatured: boolean; categoryName?: string; sellerName?: string; createdAt: string };

const inputClass = "mt-1.5 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-normal text-stone-900 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100 disabled:opacity-60";
const primaryButton = "inline-flex items-center justify-center rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:cursor-wait disabled:opacity-60";
const secondaryButton = "inline-flex items-center justify-center rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-bold text-stone-800 transition hover:bg-stone-50 disabled:opacity-50";
const dangerButton = "inline-flex items-center justify-center rounded-xl border border-red-200 bg-white px-3 py-2 text-sm font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50";

const statusTone: Record<string, string> = {
  approved: "bg-emerald-50 text-emerald-800",
  active: "bg-emerald-50 text-emerald-800",
  pending: "bg-amber-50 text-amber-800",
  rejected: "bg-red-50 text-red-700",
  sold: "bg-sky-50 text-sky-800",
};

export function AdminListings() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("newest");
  const [listings, setListings] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [actionId, setActionId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    params.set("sort", sort);
    protectedApi<{ listings: Row[] }>(`/api/admin/listings?${params}`)
      .then((result) => { if (active) { setListings(result.listings); setError(""); } })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : "Could not load listings.";
        setError(message);
        toast.error(message);
      });
    return () => { active = false; };
  }, [q, status, sort, refresh]);

  async function update(id: string, path: string, method: string, body: unknown, successMessage: string) {
    setActionId(id);
    setError("");
    try {
      await protectedApi(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      toast.success(successMessage);
      setRefresh((value) => value + 1);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not update listing.";
      setError(message);
      toast.error(message);
    } finally {
      setActionId("");
    }
  }

  async function removeConfirmed() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleting(true);
    setError("");
    try {
      await protectedApi(`/api/admin/listings/${encodeURIComponent(target.id)}`, { method: "DELETE" });
      toast.success(`"${target.title}" was removed.`);
      setDeleteTarget(null);
      setRefresh((value) => value + 1);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not remove listing.";
      setError(message);
      toast.error(message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
      <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-800">Administration</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-stone-950 sm:text-4xl">Listing moderation</h1>
      <p className="mt-2 text-stone-600">Only approved listings are visible in public marketplace routes.</p>

      <div className="mt-6 grid gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:grid-cols-3 sm:p-5">
        <label className="block text-sm font-semibold text-stone-800">Search
          <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Title or description" className={inputClass} />
        </label>
        <label className="block text-sm font-semibold text-stone-800">Status
          <select value={status} onChange={(event) => setStatus(event.target.value)} className={inputClass}>
            <option value="">All</option>
            {["pending", "approved", "rejected", "sold", "active"].map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold text-stone-800">Sort
          <select value={sort} onChange={(event) => setSort(event.target.value)} className={inputClass}>
            <option value="newest">Newest</option>
            <option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option>
            <option value="views">Most viewed</option>
          </select>
        </label>
      </div>

      {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!listings && !error && <div role="status" className="mt-5 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"><Spinner label="Loading listings…" /></div>}

      {!!listings?.length && (
        <div className="mt-6 grid gap-3">
          {listings.map((item) => (
            <article key={item.id} className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="flex flex-wrap justify-between gap-4">
                <div className="min-w-[240px] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-bold text-stone-900">{item.title}</h2>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${statusTone[item.status] ?? "bg-stone-100 text-stone-700"}`}>{item.status}</span>
                    {item.isFeatured && <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800">Featured</span>}
                  </div>
                  <p className="mt-1 text-sm text-stone-600">{item.categoryName ?? "Category unavailable"} · {item.sellerName ?? "Seller unavailable"} · {item.price.toFixed(2)} BDT</p>
                  <p className="mt-2 line-clamp-2 text-sm text-stone-600">{item.description}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {item.status === "pending" && (
                    <>
                      <button type="button" disabled={actionId === item.id} onClick={() => void update(item.id, `/api/admin/listings/${item.id}/decision`, "PATCH", { status: "approved" }, "Listing approved.")} className={primaryButton}>
                        {actionId === item.id ? "Working…" : "Approve"}
                      </button>
                      <button type="button" disabled={actionId === item.id} onClick={() => void update(item.id, `/api/admin/listings/${item.id}/decision`, "PATCH", { status: "rejected" }, "Listing rejected.")} className={secondaryButton}>
                        Reject
                      </button>
                    </>
                  )}
                  {item.status === "approved" && (
                    <button type="button" disabled={actionId === item.id} onClick={() => void update(item.id, `/api/admin/listings/${item.id}/featured`, "PATCH", { isFeatured: !item.isFeatured }, item.isFeatured ? "Removed from featured listings." : "Marked as featured.")} className={secondaryButton}>
                      {actionId === item.id ? "Working…" : item.isFeatured ? "Unfeature" : "Feature"}
                    </button>
                  )}
                  <button type="button" disabled={actionId === item.id} onClick={() => setDeleteTarget(item)} className={dangerButton}>Remove</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {listings?.length === 0 && (
        <div className="mt-6 rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
          <h2 className="text-xl font-bold text-stone-900">No listings found</h2>
          <p className="mt-2 text-sm text-stone-600">No listings match these filters. Try adjusting the search, status, or sort.</p>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove listing?"
        description={deleteTarget ? `"${deleteTarget.title}" will be removed from the marketplace. Historical order records will remain.` : ""}
        confirmLabel="Remove listing"
        busy={deleting}
        onConfirm={() => void removeConfirmed()}
        onCancel={() => { if (!deleting) setDeleteTarget(null); }}
      />
    </main>
  );
}

type Category = { id: string; name: string; description: string; image: string; isActive: boolean };
const empty: Pick<Category, "name" | "description" | "image" | "isActive"> = { name: "", description: "", image: "", isActive: true };

export function AdminCategories() {
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [editing, setEditing] = useState("");
  const [values, setValues] = useState(empty);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    protectedApi<{ categories: Category[] }>("/api/admin/categories")
      .then((result) => { if (active) { setCategories(result.categories); setError(""); } })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : "Could not load categories.";
        setError(message);
        toast.error(message);
      });
    return () => { active = false; };
  }, [refresh]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const name = values.name.trim();
    const description = values.description.trim();
    const image = values.image.trim();
    const validation = !name
      ? "Category name is required."
      : name.length > 120
        ? "Category name must be 120 characters or fewer."
        : description.length > 1000
          ? "Category description must be 1,000 characters or fewer."
          : !image
            ? "Category image is required."
            : image.length > 2048
              ? "Category image must be a URL or path of 2,048 characters or fewer."
              : "";
    if (validation) {
      setError(validation);
      toast.error(validation);
      return;
    }

    setBusy(true);
    try {
      const { category } = await protectedApi<{ category: Category }>(editing ? `/api/admin/categories/${editing}` : "/api/admin/categories", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({ name, description, image, isActive: values.isActive }),
      });
      setCategories((current) => {
        const existing = current ?? [];
        const updated = existing.some((item) => item.id === category.id)
          ? existing.map((item) => item.id === category.id ? category : item)
          : [...existing, category];
        return updated.sort((left, right) => left.name.localeCompare(right.name));
      });
      toast.success(editing ? "Category updated." : "Category created.");
      setEditing("");
      setValues(empty);
      setRefresh((value) => value + 1);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not save category.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function removeConfirmed() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleting(true);
    setError("");
    try {
      await protectedApi(`/api/admin/categories/${encodeURIComponent(target.id)}`, { method: "DELETE" });
      setCategories((current) => current?.filter((category) => category.id !== target.id) ?? []);
      toast.success(`Category "${target.name}" was deleted.`);
      setDeleteTarget(null);
      if (editing === target.id) { setEditing(""); setValues(empty); }
      setRefresh((value) => value + 1);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not delete category.";
      setError(message);
      toast.error(message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
      <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-800">Administration</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-stone-950 sm:text-4xl">Category management</h1>
      <p className="mt-2 text-stone-600">Categories with attached listings cannot be deleted; deactivate them instead.</p>

      {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      <form onSubmit={save} noValidate className="mt-6 grid gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:grid-cols-2 sm:p-6">
        <label className="block text-sm font-semibold text-stone-800">Name
          <input required maxLength={120} value={values.name} onChange={(event) => setValues({ ...values, name: event.target.value })} disabled={busy} className={inputClass} />
        </label>
        <label className="block text-sm font-semibold text-stone-800">Image URL or path
          <input required maxLength={2048} value={values.image} onChange={(event) => setValues({ ...values, image: event.target.value })} disabled={busy} className={inputClass} />
        </label>
        <label className="block text-sm font-semibold text-stone-800 sm:col-span-2">Description
          <textarea rows={3} maxLength={1000} value={values.description} onChange={(event) => setValues({ ...values, description: event.target.value })} disabled={busy} className={inputClass} />
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold text-stone-800">
          <input type="checkbox" checked={values.isActive} onChange={(event) => setValues({ ...values, isActive: event.target.checked })} disabled={busy} className="h-4 w-4 rounded border-stone-300 accent-emerald-800" />
          Active
        </label>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button disabled={busy} className={primaryButton}>
            {busy ? <Spinner label={editing ? "Saving category…" : "Creating category…"} className="text-sm font-bold text-white" /> : editing ? "Save category" : "Create category"}
          </button>
          {editing && (
            <button type="button" disabled={busy} onClick={() => { setEditing(""); setValues(empty); setError(""); }} className={secondaryButton}>Cancel edit</button>
          )}
        </div>
      </form>

      {!categories && !error && <div role="status" className="mt-5 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"><Spinner label="Loading categories…" /></div>}
      {categories?.length === 0 && (
        <div className="mt-6 rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
          <h2 className="text-xl font-bold text-stone-900">No categories yet</h2>
          <p className="mt-2 text-sm text-stone-600">Create a category above to start organizing listings.</p>
        </div>
      )}
      <div className="mt-6 grid gap-3 md:grid-cols-2">
        {categories?.map((category) => (
          <article key={category.id} className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="flex justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-bold text-stone-900">{category.name}</h2>
                <p className="mt-1 break-words text-sm text-stone-600">{category.description || "No description provided."}</p>
                <span className={`mt-2 inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${category.isActive ? "bg-emerald-50 text-emerald-800" : "bg-stone-100 text-stone-700"}`}>
                  {category.isActive ? "Active" : "Inactive"}
                </span>
              </div>
              <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-start">
                <button type="button" onClick={() => { setEditing(category.id); setValues({ name: category.name ?? "", description: category.description ?? "", image: category.image ?? "", isActive: category.isActive ?? false }); setError(""); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="text-sm font-bold text-emerald-800 hover:underline">Edit</button>
                <button type="button" onClick={() => setDeleteTarget(category)} className="text-sm font-bold text-red-700 hover:underline">Delete</button>
              </div>
            </div>
          </article>
        ))}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete category?"
        description={deleteTarget ? `"${deleteTarget.name}" will be permanently deleted. Categories with attached listings cannot be deleted.` : ""}
        confirmLabel="Delete category"
        busy={deleting}
        onConfirm={() => void removeConfirmed()}
        onCancel={() => { if (!deleting) setDeleteTarget(null); }}
      />
    </main>
  );
}
