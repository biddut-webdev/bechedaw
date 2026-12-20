"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { Spinner } from "@/components/feedback/spinner";
import { protectedApi, protectedFile } from "@/lib/protected-api";
import { toast } from "@/lib/toast";
import { Empty, Loading, ProtectedFrame } from "./admin-users";

type SellerRow = { id: string; name: string; email: string; sellerStatus?: string; identityVerificationStatus?: string; isBanned: boolean; businessName?: string };
type ApplicationRow = { id: string; user: { id: string; name: string; email: string; role: string } | null; businessName: string; businessDescription: string; status: string; createdAt: string; documentAvailable: boolean };

const statusTone: Record<string, string> = {
  approved: "bg-emerald-50 text-emerald-800",
  pending: "bg-amber-50 text-amber-800",
  rejected: "bg-red-50 text-red-700",
};

export function AdminSellers() {
  const [status, setStatus] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{ key: string; sellers?: SellerRow[]; applications?: ApplicationRow[]; error?: string } | null>(null);
  const [busyApplication, setBusyApplication] = useState("");
  const [busySeller, setBusySeller] = useState("");
  const [rejectTarget, setRejectTarget] = useState<ApplicationRow | null>(null);
  const [actionError, setActionError] = useState("");
  const key = `${status}:${refresh}`;

  useEffect(() => {
    let active = true;
    const sellerQuery = status ? `?status=${encodeURIComponent(status)}` : "";
    Promise.all([
      protectedApi<{ sellers: SellerRow[] }>(`/api/admin/sellers${sellerQuery}`),
      protectedApi<{ applications: ApplicationRow[] }>("/api/admin/seller-applications?status=pending"),
    ]).then(([sellers, applications]) => {
      if (active) setResult({ key, sellers: sellers.sellers, applications: applications.applications });
    }).catch((error: unknown) => {
      if (!active) return;
      const message = error instanceof Error ? error.message : "Could not load seller accounts.";
      setResult({ key, error: message });
      toast.error(message);
    });
    return () => { active = false; };
  }, [key, status]);

  async function approve(applicationId: string) {
    setBusyApplication(applicationId);
    setActionError("");
    try {
      await protectedApi(`/api/admin/seller-applications/${encodeURIComponent(applicationId)}/approve`, { method: "PATCH" });
      toast.success("Seller application approved.");
      setRefresh((value) => value + 1);
    } catch (error) {
      const message = error instanceof Error ? error.message : "The application could not be approved.";
      setActionError(message);
      toast.error(message);
    } finally { setBusyApplication(""); }
  }

  async function approveSeller(sellerId: string) {
    setBusySeller(sellerId);
    setActionError("");
    try {
      await protectedApi(`/api/admin/sellers/${encodeURIComponent(sellerId)}/approve`, { method: "PATCH" });
      toast.success("Seller account approved.");
      setRefresh((value) => value + 1);
    } catch (error) {
      const message = error instanceof Error ? error.message : "The seller account could not be approved.";
      setActionError(message);
      toast.error(message);
    } finally { setBusySeller(""); }
  }

  async function toggleSellerBan(seller: SellerRow) {
    setBusySeller(seller.id);
    setActionError("");
    try {
      await protectedApi(`/api/admin/sellers/${encodeURIComponent(seller.id)}/ban`, {
        method: "PATCH", body: JSON.stringify({ isBanned: !seller.isBanned }),
      });
      toast.success(seller.isBanned ? "Seller suspension removed." : "Seller suspended.");
      setRefresh((value) => value + 1);
    } catch (error) {
      const message = error instanceof Error ? error.message : "The seller status could not be updated.";
      setActionError(message);
      toast.error(message);
    } finally { setBusySeller(""); }
  }

  async function verifySeller(sellerId: string) {
    setBusySeller(sellerId);
    setActionError("");
    try {
      await protectedApi(`/api/admin/sellers/${encodeURIComponent(sellerId)}/verification`, {
        method: "PATCH", body: JSON.stringify({ status: "verified" }),
      });
      toast.success("Seller identity marked verified.");
      setRefresh((value) => value + 1);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Seller identity could not be verified.";
      setActionError(message);
      toast.error(message);
    } finally { setBusySeller(""); }
  }

  async function reject(applicationId: string) {
    setBusyApplication(applicationId);
    setActionError("");
    try {
      await protectedApi(`/api/admin/seller-applications/${encodeURIComponent(applicationId)}/reject`, { method: "PATCH" });
      toast.success("Seller application rejected.");
      setRejectTarget(null);
      setRefresh((value) => value + 1);
    } catch (error) {
      const message = error instanceof Error ? error.message : "The application could not be rejected.";
      setActionError(message);
      toast.error(message);
    } finally { setBusyApplication(""); }
  }

  async function download(applicationId: string, name: string) {
    setActionError("");
    try {
      const blob = await protectedFile(`/api/seller-applications/${encodeURIComponent(applicationId)}/document`);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${name.replace(/[^a-z0-9-_]/gi, "-")}-seller-document`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      const message = error instanceof Error ? error.message : "The document could not be downloaded.";
      setActionError(message);
      toast.error(message);
    }
  }

  const current = result?.key === key ? result : null;
  const pendingApplicationUserIds = new Set(
    (current?.applications ?? []).flatMap((application) => application.user?.id ? [application.user.id] : []),
  );
  return (
    <ProtectedFrame title="Sellers & applications" description="Browse seller accounts and review pending seller applications.">
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <label htmlFor="seller-status" className="text-sm font-semibold text-stone-800">Seller status</label>
        <select id="seller-status" value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100">
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>
      {actionError && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{actionError}</p>}
      <h2 className="text-xl font-bold text-stone-950">Seller accounts</h2>
      {!current && <div className="mt-4"><Loading /></div>}
      {current?.error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{current.error}</p>}
      {current?.sellers && (current.sellers.length ? (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {current.sellers.map((seller) => (
            <div key={seller.id} className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm transition hover:border-emerald-400 hover:shadow-md">
              <Link href={`/dashboard/admin/sellers/${seller.id}`} className="block rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate font-bold text-stone-900">{seller.businessName || seller.name}</h3>
                    <p className="mt-1 truncate text-sm text-stone-600">{seller.email}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold capitalize ${statusTone[seller.sellerStatus ?? ""] ?? "bg-stone-100 text-stone-700"}`}>{seller.sellerStatus ?? "unspecified"}</span>
                </div>
              </Link>
              <p className="mt-2 text-xs text-stone-600">Identity: {seller.identityVerificationStatus ?? "unverified"}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {seller.sellerStatus === "pending" && !pendingApplicationUserIds.has(seller.id) && (
                  <button type="button" disabled={busySeller === seller.id} onClick={() => void approveSeller(seller.id)} className="inline-flex items-center justify-center rounded-xl bg-emerald-800 px-3 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:cursor-wait disabled:opacity-60">
                    {busySeller === seller.id ? "Approving…" : "Approve seller"}
                  </button>
                )}
                <button type="button" disabled={busySeller === seller.id} onClick={() => void toggleSellerBan(seller)} className="rounded-xl border border-red-200 bg-white px-3 py-2 text-sm font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50">
                  {seller.isBanned ? "Restore seller" : "Suspend seller"}
                </button>
                {seller.identityVerificationStatus !== "verified" && (
                  <button type="button" disabled={busySeller === seller.id} onClick={() => void verifySeller(seller.id)} className="rounded-xl border border-emerald-200 bg-white px-3 py-2 text-sm font-bold text-emerald-800 transition hover:bg-emerald-50 disabled:opacity-50">
                    Mark identity verified
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : <div className="mt-4"><Empty text="No seller accounts match this status." /></div>)}

      <h2 className="mt-10 text-xl font-bold text-stone-950">Pending applications</h2>
      <p className="mt-1 text-sm text-stone-600">Approve pending seller accounts above, or review pending seller applications below. Seller access is granted after approval, and rejected applicants may submit a new application.</p>
      {current?.applications?.length ? (
        <div className="mt-4 grid gap-4">
          {current.applications.map((application) => (
            <article key={application.id} className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="font-bold text-stone-900">{application.businessName}</h3>
                  <p className="mt-1 break-words text-sm text-stone-600">Applicant: {application.user?.name ?? "Account unavailable"} · {application.user?.email ?? ""}</p>
                  <p className="mt-3 max-w-3xl whitespace-pre-line text-sm leading-6 text-stone-700">{application.businessDescription}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={!application.documentAvailable} onClick={() => void download(application.id, application.businessName)} className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-bold text-stone-800 transition hover:bg-stone-50 disabled:opacity-50">View document</button>
                  <button type="button" disabled={busyApplication === application.id} onClick={() => void approve(application.id)} className="inline-flex items-center justify-center rounded-xl bg-emerald-800 px-3 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:cursor-wait disabled:opacity-60">
                    {busyApplication === application.id ? <Spinner label="Approving…" className="text-sm font-bold text-white" /> : "Approve seller"}
                  </button>
                  <button type="button" disabled={busyApplication === application.id} onClick={() => setRejectTarget(application)} className="inline-flex items-center justify-center rounded-xl border border-red-200 bg-white px-3 py-2 text-sm font-bold text-red-700 transition hover:bg-red-50 disabled:cursor-wait disabled:opacity-50">
                    Reject
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : current && !current.error ? <div className="mt-4"><Empty text="There are no pending seller applications." /></div> : null}
      <ConfirmDialog
        open={Boolean(rejectTarget)}
        title="Reject this seller application?"
        description={rejectTarget ? `"${rejectTarget.businessName}" will be marked rejected. The applicant keeps their existing user or seller role and may submit a new application.` : ""}
        confirmLabel="Reject application"
        tone="danger"
        busy={Boolean(rejectTarget && busyApplication === rejectTarget.id)}
        onConfirm={() => { if (rejectTarget) void reject(rejectTarget.id); }}
        onCancel={() => { if (!busyApplication) setRejectTarget(null); }}
      />
    </ProtectedFrame>
  );
}

type SellerDetailData = {
  seller: SellerRow;
  listings: Array<{ id: string; title: string; price: number; status: string; views: number; createdAt: string }>;
  sales: Array<{ id: string; listingId?: string; amount: number; status: string; paymentStatus: string; createdAt: string }>;
};

export function AdminSellerDetail({ sellerId }: { sellerId: string }) {
  const [result, setResult] = useState<{ key: string; data?: SellerDetailData; error?: string } | null>(null);

  useEffect(() => {
    let active = true;
    protectedApi<SellerDetailData>(`/api/admin/sellers/${encodeURIComponent(sellerId)}`)
      .then((data) => { if (active) setResult({ key: sellerId, data }); })
      .catch((error: unknown) => { if (active) setResult({ key: sellerId, error: error instanceof Error ? error.message : "Could not load seller details." }); });
    return () => { active = false; };
  }, [sellerId]);

  const current = result?.key === sellerId ? result : null;
  return (
    <ProtectedFrame title="Seller details" description="Listings and sales for this seller account.">
      <Link href="/dashboard/admin/sellers" className="mb-5 inline-flex text-sm font-bold text-emerald-800 hover:underline">← All sellers</Link>
      {!current && <Loading />}
      {current?.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{current.error}</p>}
      {current?.data && (
        <>
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="text-xl font-bold text-stone-950">{current.data.seller.businessName || current.data.seller.name}</h2>
            <p className="mt-1 break-all text-stone-600">{current.data.seller.email}</p>
            <p className="mt-2 text-sm capitalize text-stone-700">Status: {current.data.seller.sellerStatus ?? "unspecified"}</p>
            <p className="mt-1 text-sm text-stone-700">Account: {current.data.seller.isBanned ? "Suspended" : "Active"}</p>
            <p className="mt-1 text-sm capitalize text-stone-700">Identity: {current.data.seller.identityVerificationStatus ?? "unverified"}</p>
          </div>
          <h2 className="mt-8 text-lg font-bold text-stone-950">Listings</h2>
          {current.data.listings.length ? (
            <div className="mt-3 grid gap-2">
              {current.data.listings.map((listing) => (
                <div key={listing.id} className="flex flex-wrap justify-between gap-2 rounded-xl border border-stone-200 bg-white p-4 text-sm shadow-sm">
                  <span className="font-semibold text-stone-900">{listing.title}</span>
                  <span className="tabular-nums">{listing.price.toFixed(2)} BDT</span>
                  <span className="capitalize text-stone-700">{listing.status}</span>
                  <span className="text-stone-600">{listing.views ?? 0} views</span>
                </div>
              ))}
            </div>
          ) : <div className="mt-3"><Empty text="This seller has no listings." /></div>}
          <h2 className="mt-8 text-lg font-bold text-stone-950">Sales</h2>
          {current.data.sales.length ? (
            <div className="mt-3 grid gap-2">
              {current.data.sales.map((sale) => (
                <div key={sale.id} className="flex flex-wrap justify-between gap-2 rounded-xl border border-stone-200 bg-white p-4 text-sm shadow-sm">
                  <span className="break-all font-mono text-xs text-stone-600">{sale.id}</span>
                  <span className="tabular-nums">{sale.amount.toFixed(2)} BDT</span>
                  <span className="capitalize text-stone-700">{sale.status} · {sale.paymentStatus}</span>
                </div>
              ))}
            </div>
          ) : <div className="mt-3"><Empty text="This seller has no sales yet." /></div>}
        </>
      )}
    </ProtectedFrame>
  );
}
