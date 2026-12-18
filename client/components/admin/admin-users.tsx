"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { Spinner } from "@/components/feedback/spinner";
import { protectedApi } from "@/lib/protected-api";
import { toast } from "@/lib/toast";

type UserRow = { id: string; name: string; email: string; isBanned: boolean; createdAt: string };

export function AdminUsers() {
  const [query, setQuery] = useState("");
  const [input, setInput] = useState("");
  const [result, setResult] = useState<{ key: string; users?: UserRow[]; error?: string } | null>(null);
  const key = query;

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    protectedApi<{ users: UserRow[] }>(`/api/admin/users${params.size ? `?${params}` : ""}`)
      .then((data) => { if (active) setResult({ key, users: data.users }); })
      .catch((error: unknown) => {
        if (!active) return;
        const message = error instanceof Error ? error.message : "Could not load users.";
        setResult({ key, error: message });
        toast.error(message);
      });
    return () => { active = false; };
  }, [key, query]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuery(input.trim());
  }

  const current = result?.key === key ? result : null;
  return (
    <ProtectedFrame title="Users" description="Search user-role accounts and manage account access.">
      <form onSubmit={search} className="mb-6 flex max-w-xl flex-col gap-2 sm:flex-row">
        <label htmlFor="admin-user-search" className="sr-only">Search name or email</label>
        <input id="admin-user-search" value={input} onChange={(event) => setInput(event.target.value)} placeholder="Search name or email" className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100" />
        <button className="rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900">Search</button>
      </form>
      {!current && <Loading />}
      {current?.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{current.error}</p>}
      {current?.users && (current.users.length ? (
        <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm">
          <table className="w-full min-w-[600px] text-left text-sm">
            <caption className="sr-only">User accounts matching the search</caption>
            <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
              <tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Access</th><th className="px-4 py-3">Details</th></tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {current.users.map((user) => (
                <tr key={user.id} className="transition hover:bg-stone-50/60">
                  <td className="px-4 py-3 font-semibold text-stone-900">{user.name}</td>
                  <td className="px-4 py-3 text-stone-700">{user.email}</td>
                  <td className="px-4 py-3">{user.isBanned ? <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700">Banned</span> : <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">Active</span>}</td>
                  <td className="px-4 py-3"><Link href={`/dashboard/admin/users/${user.id}`} className="font-bold text-emerald-800 hover:underline">View account</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty text="No user accounts match this search." />)}
    </ProtectedFrame>
  );
}

type AdminUser = UserRow & { role: string; businessName?: string };
type AdminOrder = { id: string; amount: number; status: string; paymentStatus: string; createdAt: string };

export function AdminUserDetail({ userId }: { userId: string }) {
  const [data, setData] = useState<{ key: string; user?: AdminUser; orders?: AdminOrder[]; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const key = `${userId}:${refresh}`;

  useEffect(() => {
    let active = true;
    protectedApi<{ user: AdminUser; orders: AdminOrder[] }>(`/api/admin/users/${encodeURIComponent(userId)}`)
      .then((response) => { if (active) setData({ key, ...response }); })
      .catch((error: unknown) => {
        if (!active) return;
        const message = error instanceof Error ? error.message : "Could not load this account.";
        setData({ key, error: message });
        toast.error(message);
      });
    return () => { active = false; };
  }, [key, userId]);

  async function applyBan(isBanned: boolean) {
    setBusy(true);
    setActionError("");
    try {
      await protectedApi(`/api/admin/users/${encodeURIComponent(userId)}/ban`, { method: "PATCH", body: JSON.stringify({ isBanned }) });
      toast.success(isBanned ? "User account banned." : "User account unbanned.");
      setConfirmOpen(false);
      setRefresh((value) => value + 1);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not update this account.";
      setActionError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  const current = data?.key === key ? data : null;
  const targetBanned = !(current?.user?.isBanned ?? false);

  return (
    <ProtectedFrame title="User account" description="Account details and orders placed by this user.">
      <Link href="/dashboard/admin/users" className="mb-5 inline-flex text-sm font-bold text-emerald-800 hover:underline">← All users</Link>
      {!current && <Loading />}
      {current?.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{current.error}</p>}
      {current?.user && (
        <>
          <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="min-w-0">
              <h2 className="text-xl font-bold text-stone-950">{current.user.name}</h2>
              <p className="mt-1 break-all text-stone-600">{current.user.email}</p>
              <p className="mt-3 text-sm text-stone-700">Status: <strong className={current.user.isBanned ? "text-red-700" : "text-emerald-800"}>{current.user.isBanned ? "Banned" : "Active"}</strong></p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmOpen(true)}
              className={`rounded-xl px-4 py-2 text-sm font-bold transition disabled:opacity-50 ${
                current.user.isBanned
                  ? "border border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-50"
                  : "border border-red-200 bg-white text-red-700 hover:bg-red-50"
              }`}
            >
              {busy ? "Updating…" : current.user.isBanned ? "Unban user" : "Ban user"}
            </button>
          </div>
          {actionError && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{actionError}</p>}
          <h2 className="mt-8 text-lg font-bold text-stone-950">Orders</h2>
          {current.orders?.length ? (
            <div className="mt-3 grid gap-3">
              {current.orders.map((order) => (
                <article key={order.id} className="flex flex-wrap justify-between gap-2 rounded-xl border border-stone-200 bg-white p-4 text-sm shadow-sm">
                  <span className="break-all font-mono text-xs text-stone-600">{order.id}</span>
                  <span className="font-semibold">{order.amount.toFixed(2)} BDT</span>
                  <span className="capitalize text-stone-700">{order.status} · {order.paymentStatus}</span>
                </article>
              ))}
            </div>
          ) : <div className="mt-3"><Empty text="No orders have been placed by this user." /></div>}
        </>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title={targetBanned ? "Ban this user?" : "Unban this user?"}
        description={targetBanned
          ? "The user will lose access to authenticated actions while banned. Existing records remain unchanged."
          : "The user will regain access to authenticated actions for their role."}
        confirmLabel={targetBanned ? "Ban user" : "Unban user"}
        tone={targetBanned ? "danger" : "primary"}
        busy={busy}
        onConfirm={() => void applyBan(targetBanned)}
        onCancel={() => { if (!busy) setConfirmOpen(false); }}
      />
    </ProtectedFrame>
  );
}

export function ProtectedFrame({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto min-h-[60vh] max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
      <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-800">Administration</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-stone-950 sm:text-4xl">{title}</h1>
      <p className="mt-2 text-stone-600">{description}</p>
      <section className="mt-7">{children}</section>
    </main>
  );
}

export function Loading() {
  return <div role="status" className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"><Spinner label="Loading…" /></div>;
}

export function Empty({ text }: { text: string }) {
  return <p className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-600">{text}</p>;
}
