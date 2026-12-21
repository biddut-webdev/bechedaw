"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { protectedApi } from "@/lib/protected-api";

type StatusTone = "emerald" | "amber" | "stone" | "red" | "sky";

const toneClasses: Record<StatusTone, string> = {
  emerald: "bg-emerald-50 text-emerald-800",
  amber: "bg-amber-50 text-amber-800",
  stone: "bg-stone-100 text-stone-700",
  red: "bg-red-50 text-red-700",
  sky: "bg-sky-50 text-sky-800",
};

function money(value: number): string {
  return `${value.toFixed(2)} BDT`;
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function statusTone(status: string): StatusTone {
  if (["paid", "delivered", "approved", "active"].includes(status)) return "emerald";
  if (["pending", "confirmed"].includes(status)) return "amber";
  if (["failed", "rejected", "cancelled", "refunded"].includes(status)) return "red";
  if (["shipped", "sold"].includes(status)) return "sky";
  return "stone";
}

function Pill({ children, tone }: { children: ReactNode; tone: StatusTone }) {
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold capitalize ${toneClasses[tone]}`}>{children}</span>;
}

function PageHeading({ kicker, title, description, children }: { kicker: string; title: string; description: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-800">{kicker}</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-stone-950 sm:text-4xl">{title}</h1>
        <p className="mt-2 max-w-2xl text-stone-600">{description}</p>
      </div>
      {children}
    </div>
  );
}

function StatCard({ label, value, hint, accent = "emerald" }: { label: string; value: string; hint?: string; accent?: "emerald" | "amber" | "sky" | "stone" }) {
  const accents = {
    emerald: "border-emerald-200 bg-emerald-50/70",
    amber: "border-amber-200 bg-amber-50/70",
    sky: "border-sky-200 bg-sky-50/70",
    stone: "border-stone-200 bg-white",
  } as const;
  return (
    <article className={`rounded-2xl border p-5 shadow-sm ${accents[accent]}`}>
      <p className="text-xs font-bold uppercase tracking-wider text-stone-500">{label}</p>
      <p className="mt-2 break-words text-2xl font-extrabold tracking-tight text-stone-950 sm:text-3xl">{value}</p>
      {hint && <p className="mt-2 text-xs leading-5 text-stone-600">{hint}</p>}
    </article>
  );
}

function Panel({ title, description, action, children, className = "" }: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-stone-950">{title}</h2>
          {description && <p className="mt-1 text-sm text-stone-600">{description}</p>}
        </div>
        {action}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function LoadingState({ label }: { label: string }) {
  return (
    <div role="status" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <span className="sr-only">{label}</span>
      {[0, 1, 2, 3].map((item) => (
        <div key={item} className="h-28 animate-pulse rounded-2xl border border-stone-200 bg-white/70" />
      ))}
    </div>
  );
}

function ErrorState({ message }: { message: string }) {
  return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{message}</p>;
}

function EmptyState({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-stone-300 bg-stone-50/60 p-6 text-center text-sm text-stone-600">{children}</p>;
}

function TrendChart({ title, description, points, format = String }: {
  title: string;
  description?: string;
  points: Array<{ label: string; value: number }>;
  format?: (value: number) => string;
}) {
  const max = Math.max(...points.map((point) => point.value), 0) || 1;
  return (
    <Panel title={title} description={description}>
      {points.length === 0 ? (
        <EmptyState>No monthly data yet.</EmptyState>
      ) : (
        <ol className="space-y-3.5" aria-label={`${title} by month`}>
          {points.map((point) => (
            <li key={point.label} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-3 text-sm">
              <span className="font-semibold text-stone-600">{point.label}</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-stone-100" aria-hidden="true">
                <span className="block h-full rounded-full bg-emerald-700" style={{ width: `${Math.max((point.value / max) * 100, point.value > 0 ? 3 : 0)}%` }} />
              </span>
              <span className="min-w-20 text-right font-bold tabular-nums text-stone-900">{format(point.value)}</span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function BreakdownRow({ label, value, total, tone = "emerald" }: { label: string; value: number; total: number; tone?: StatusTone }) {
  const width = total > 0 ? Math.max((value / total) * 100, value > 0 ? 3 : 0) : 0;
  const barTone: Record<StatusTone, string> = {
    emerald: "bg-emerald-700",
    amber: "bg-amber-500",
    stone: "bg-stone-400",
    red: "bg-red-500",
    sky: "bg-sky-500",
  };
  return (
    <li className="grid grid-cols-[7rem_minmax(0,1fr)_2.5rem] items-center gap-3 text-sm">
      <span className="font-semibold capitalize text-stone-600">{label}</span>
      <span className="h-2 overflow-hidden rounded-full bg-stone-100" aria-hidden="true">
        <span className={`block h-full rounded-full ${barTone[tone]}`} style={{ width: `${width}%` }} />
      </span>
      <span className="text-right font-bold tabular-nums text-stone-900">{value}</span>
    </li>
  );
}

/* ------------------------------ Buyer dashboard ------------------------------ */

type BuyerData = {
  stats: { totalOrders: number; totalSpent: number; wishlistCount: number };
  recentOrders: Array<{
    id: string; listingId: string; listingTitle: string; amount: number;
    status: string; paymentStatus: string; createdAt: string;
  }>;
  recentReviews: Array<{
    id: string; orderId: string; listingId: string; listingTitle: string;
    sellerName: string; rating: number; comment: string; createdAt: string;
  }>;
  currency: string;
};

export function BuyerDashboard() {
  const [data, setData] = useState<BuyerData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    protectedApi<BuyerData>("/api/dashboard/user")
      .then((result) => { if (active) setData(result); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load your dashboard."); });
    return () => { active = false; };
  }, []);

  return (
    <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
      <PageHeading kicker="Buyer overview" title="Your marketplace snapshot" description="Track your orders, spending, saved listings, and the latest feedback you have shared.">
        <div className="flex flex-wrap gap-2">
          <Link href="/dashboard/user/wishlist" className="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-bold text-stone-800 shadow-sm transition hover:bg-stone-50">View wishlist</Link>
          <Link href="/dashboard/user/orders" className="rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900">View all orders</Link>
        </div>
      </PageHeading>

      <div className="mt-7">
        {error && <ErrorState message={error} />}
        {!data && !error && <LoadingState label="Loading buyer statistics" />}
        {data && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <StatCard label="Total Orders Placed" value={String(data.stats.totalOrders)} hint="All orders you have placed" />
              <StatCard label="Total Amount Spent" value={money(data.stats.totalSpent)} hint="Paid orders excluding cancelled and refunded orders" accent="amber" />
              <StatCard label="Wishlist Count" value={String(data.stats.wishlistCount)} hint="Listings saved to your wishlist" accent="sky" />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <Panel title="Recent Orders" description="Your five most recent orders." action={<Link href="/dashboard/user/orders" className="text-sm font-bold text-emerald-800 hover:underline">See all</Link>}>
                {data.recentOrders.length === 0 ? (
                  <EmptyState>You have not placed any orders yet. Browse listings to find something you love.</EmptyState>
                ) : (
                  <ul className="space-y-3">
                    {data.recentOrders.map((order) => (
                      <li key={order.id}>
                        <Link href={`/dashboard/user/orders/${encodeURIComponent(order.id)}`} className="block rounded-xl border border-stone-200 p-4 transition hover:border-emerald-400 hover:bg-emerald-50/30">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-bold text-stone-900">{order.listingTitle}</p>
                              <p className="mt-1 text-xs text-stone-500">Placed {formatDate(order.createdAt)}</p>
                            </div>
                            <span className="font-extrabold text-stone-950">{money(order.amount)}</span>
                          </div>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <Pill tone={statusTone(order.status)}>{order.status}</Pill>
                            <Pill tone={statusTone(order.paymentStatus)}>Payment {order.paymentStatus}</Pill>
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>

              <Panel title="Recent Reviews" description="Your latest submitted feedback." action={<Link href="/dashboard/user/reviews" className="text-sm font-bold text-emerald-800 hover:underline">See all</Link>}>
                {data.recentReviews.length === 0 ? (
                  <EmptyState>No reviews yet. Once a delivered order arrives, you can share your experience.</EmptyState>
                ) : (
                  <ul className="space-y-3">
                    {data.recentReviews.map((review) => (
                      <li key={review.id} className="rounded-xl border border-stone-200 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-bold text-stone-900">{review.listingTitle}</p>
                            <p className="mt-1 text-xs text-stone-500">Sold by {review.sellerName} · {formatDate(review.createdAt)}</p>
                          </div>
                          <span aria-label={`${review.rating} out of 5 stars`} className="tracking-tight text-amber-500">
                            {"★".repeat(review.rating)}<span className="text-stone-300">{"★".repeat(5 - review.rating)}</span>
                          </span>
                        </div>
                        <p className="mt-3 whitespace-pre-line text-sm text-stone-700">{review.comment}</p>
                        <Link href={`/dashboard/user/orders/${encodeURIComponent(review.orderId)}`} className="mt-3 inline-flex text-xs font-bold text-emerald-800 hover:underline">View order</Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

/* ------------------------------ Seller dashboard ----------------------------- */

type SellerData = {
  stats: {
    listings: { total: number; active: number; approved: number; pending: number; sold: number; rejected: number };
    totalOrders: number;
    totalRevenue: number;
    pendingShipments: number;
  };
  listingStatusDistribution: Array<{ status: string; count: number }>;
  recentOrders: Array<{
    id: string; listingId: string; listingTitle: string; buyerName: string;
    buyerEmail: string; amount: number; status: string; paymentStatus: string; createdAt: string;
  }>;
  monthlyRevenue: Array<{ month: string; revenue: number }>;
  currency: string;
};

export function SellerDashboard() {
  const [data, setData] = useState<SellerData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    protectedApi<SellerData>("/api/dashboard/seller")
      .then((result) => { if (active) setData(result); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load seller statistics."); });
    return () => { active = false; };
  }, []);

  return (
    <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
      <PageHeading kicker="Seller overview" title="Your sales performance" description="Monitor listing health, received orders, verified sales revenue, and shipments awaiting action.">
        <div className="flex flex-wrap gap-2">
          <Link href="/dashboard/seller/listings/create" className="rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900">Create listing</Link>
          <Link href="/dashboard/seller/sales" className="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-bold text-stone-800 transition hover:bg-stone-50">View sales</Link>
        </div>
      </PageHeading>

      <div className="mt-7">
        {error && <ErrorState message={error} />}
        {!data && !error && <LoadingState label="Loading seller statistics" />}
        {data && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Total Listings" value={String(data.stats.listings.total)} hint={`Active ${data.stats.listings.active} · Pending ${data.stats.listings.pending} · Sold ${data.stats.listings.sold}`} />
              <StatCard label="Total Orders Received" value={String(data.stats.totalOrders)} hint="All orders placed for your listings" accent="sky" />
              <StatCard label="Total Sales Revenue" value={money(data.stats.totalRevenue)} hint="Verified paid transactions for your orders" accent="amber" />
              <StatCard label="Pending Shipments" value={String(data.stats.pendingShipments)} hint="Paid, confirmed orders awaiting shipment" accent="stone" />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <TrendChart
                title="Monthly revenue trends"
                description="Verified paid transaction totals grouped by month (UTC)."
                points={data.monthlyRevenue.map((row) => ({ label: row.month, value: row.revenue }))}
                format={money}
              />
              <Panel title="Listing status distribution" description="Counts from your listings grouped by current status.">
                {data.stats.listings.total === 0 ? (
                  <EmptyState>No listings yet. Create your first listing to start selling.</EmptyState>
                ) : (
                  <>
                    <div className="mb-5 flex flex-wrap gap-2">
                      <Pill tone="emerald">Active {data.stats.listings.active}</Pill>
                      <Pill tone="amber">Pending {data.stats.listings.pending}</Pill>
                      <Pill tone="sky">Sold {data.stats.listings.sold}</Pill>
                      <Pill tone="stone">Approved {data.stats.listings.approved}</Pill>
                      <Pill tone="red">Rejected {data.stats.listings.rejected}</Pill>
                    </div>
                    <ul className="space-y-3">
                      {data.listingStatusDistribution.map((row) => (
                        <BreakdownRow key={row.status} label={row.status} value={row.count} total={data.stats.listings.total} tone={statusTone(row.status)} />
                      ))}
                    </ul>
                    <p className="mt-4 text-xs text-stone-500">Active includes listings with status approved or active.</p>
                  </>
                )}
              </Panel>
            </div>

            <Panel title="Recent Orders" description="The five newest orders received for your listings." action={<Link href="/dashboard/seller/sales" className="text-sm font-bold text-emerald-800 hover:underline">Manage sales</Link>}>
              {data.recentOrders.length === 0 ? (
                <EmptyState>No orders received yet. Once buyers purchase your listings, they will appear here.</EmptyState>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="border-b border-stone-200 text-xs uppercase tracking-wide text-stone-500">
                      <tr>
                        <th className="px-2 py-3 font-bold">Listing</th>
                        <th className="px-2 py-3 font-bold">Buyer</th>
                        <th className="px-2 py-3 font-bold">Amount</th>
                        <th className="px-2 py-3 font-bold">Order status</th>
                        <th className="px-2 py-3 font-bold">Payment</th>
                        <th className="px-2 py-3 font-bold">Placed</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {data.recentOrders.map((order) => (
                        <tr key={order.id}>
                          <td className="px-2 py-3.5 font-semibold text-stone-900">{order.listingTitle}</td>
                          <td className="px-2 py-3.5">
                            <span className="block font-medium text-stone-800">{order.buyerName}</span>
                            <span className="block text-xs text-stone-500">{order.buyerEmail}</span>
                          </td>
                          <td className="px-2 py-3.5 font-bold text-stone-900">{money(order.amount)}</td>
                          <td className="px-2 py-3.5"><Pill tone={statusTone(order.status)}>{order.status}</Pill></td>
                          <td className="px-2 py-3.5"><Pill tone={statusTone(order.paymentStatus)}>{order.paymentStatus}</Pill></td>
                          <td className="px-2 py-3.5 text-stone-600">{formatDate(order.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>
        )}
      </div>
    </main>
  );
}

/* ------------------------------ Admin dashboard ------------------------------ */

type AdminData = {
  stats: {
    totalUsers: number;
    sellers: { total: number; pending: number; approved: number; rejected: number };
    listings: { total: number; active: number; approved: number; pending: number; sold: number; rejected: number };
    totalOrders: number;
    totalRevenue: number;
  };
  listingStatusDistribution: Array<{ status: string; count: number }>;
  monthlyListings: Array<{ month: string; listings: number }>;
  monthlyOrders: Array<{ month: string; orders: number }>;
  monthlyRevenue: Array<{ month: string; revenue: number }>;
  popularCategories: Array<{ id: string; name: string; listingCount: number }>;
  sellerApplications: {
    total: number; pending: number; approved: number; rejected: number;
    monthly: Array<{ month: string; total: number; pending: number; approved: number; rejected: number }>;
    approvals: Array<{ month: string; approved: number; rejected: number }>;
  };
  sellerPerformance: Array<{
    id: string; name: string; email: string; businessName?: string;
    sellerStatus?: string; listings: number; orders: number; revenue: number;
  }>;
  currency: string;
};

export function AdminDashboard() {
  const [data, setData] = useState<AdminData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    protectedApi<AdminData>("/api/dashboard/admin")
      .then((result) => { if (active) setData(result); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load platform analytics."); });
    return () => { active = false; };
  }, []);

  return (
    <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
      <PageHeading kicker="Admin analytics" title="Platform overview" description="Platform-wide users, sellers, listings, orders, verified revenue, category popularity, application trends, and per-seller totals.">
        <Link href="/dashboard/admin/transactions" className="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-bold text-stone-800 transition hover:bg-stone-50">Revenue monitor</Link>
      </PageHeading>

      <div className="mt-7">
        {error && <ErrorState message={error} />}
        {!data && !error && <LoadingState label="Loading platform analytics" />}
        {data && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
              <StatCard label="Total Users" value={String(data.stats.totalUsers)} hint="Accounts with the buyer role" />
              <StatCard label="Total Sellers" value={String(data.stats.sellers.total)} hint={`Pending ${data.stats.sellers.pending} · Approved ${data.stats.sellers.approved} · Rejected ${data.stats.sellers.rejected}`} accent="sky" />
              <StatCard label="Total Listings" value={String(data.stats.listings.total)} hint={`Active ${data.stats.listings.active} · Pending ${data.stats.listings.pending} · Sold ${data.stats.listings.sold}`} accent="stone" />
              <StatCard label="Total Orders" value={String(data.stats.totalOrders)} hint="All orders across the platform" accent="amber" />
              <StatCard label="Total Revenue" value={money(data.stats.totalRevenue)} hint="Verified paid transactions (gross)" accent="emerald" />
            </div>

            <div className="grid gap-5 xl:grid-cols-3">
              <TrendChart
                title="Monthly listing trends"
                description="New listings grouped by creation month (UTC)."
                points={data.monthlyListings.map((row) => ({ label: row.month, value: row.listings }))}
              />
              <TrendChart
                title="Monthly order trends"
                description="Orders placed grouped by creation month (UTC)."
                points={data.monthlyOrders.map((row) => ({ label: row.month, value: row.orders }))}
              />
              <TrendChart
                title="Monthly revenue trends"
                description="Verified paid transactions grouped by month (UTC)."
                points={data.monthlyRevenue.map((row) => ({ label: row.month, value: row.revenue }))}
                format={money}
              />
            </div>

            <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
              <Panel title="Listing status distribution" description="All listings grouped by current status.">
                {data.stats.listings.total === 0 ? (
                  <EmptyState>No listings have been created yet.</EmptyState>
                ) : (
                  <>
                    <div className="mb-5 flex flex-wrap gap-2">
                      <Pill tone="emerald">Active {data.stats.listings.active}</Pill>
                      <Pill tone="amber">Pending {data.stats.listings.pending}</Pill>
                      <Pill tone="sky">Sold {data.stats.listings.sold}</Pill>
                    </div>
                    <ul className="space-y-3">
                      {data.listingStatusDistribution.map((row) => (
                        <BreakdownRow key={row.status} label={row.status} value={row.count} total={data.stats.listings.total} tone={statusTone(row.status)} />
                      ))}
                    </ul>
                    <p className="mt-4 text-xs text-stone-500">Active counts listings with status approved or active; approved is also shown separately.</p>
                  </>
                )}
              </Panel>

              <Panel title="Popular categories" description="Ranked by total listing count.">
                {data.popularCategories.length === 0 ? (
                  <EmptyState>No categories have been created yet.</EmptyState>
                ) : (
                  <ol className="space-y-2.5">
                    {data.popularCategories.map((category, index) => (
                      <li key={category.id} className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 px-3.5 py-3 text-sm">
                        <span className="flex min-w-0 items-center gap-3">
                          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-stone-100 text-xs font-extrabold text-stone-600">{index + 1}</span>
                          <span className="truncate font-semibold text-stone-800">{category.name}</span>
                        </span>
                        <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">{category.listingCount} listing{category.listingCount === 1 ? "" : "s"}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </Panel>

              <Panel title="Seller applications" description="Pending counts and approval trends." className="lg:col-span-2 xl:col-span-1">
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-center">
                    <p className="text-xs font-bold uppercase tracking-wide text-amber-800">Pending</p>
                    <p className="mt-1 text-2xl font-extrabold text-stone-950">{data.sellerApplications.pending}</p>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-center">
                    <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">Approved</p>
                    <p className="mt-1 text-2xl font-extrabold text-stone-950">{data.sellerApplications.approved}</p>
                  </div>
                  <div className="rounded-xl border border-red-200 bg-red-50/70 p-3 text-center">
                    <p className="text-xs font-bold uppercase tracking-wide text-red-700">Rejected</p>
                    <p className="mt-1 text-2xl font-extrabold text-stone-950">{data.sellerApplications.rejected}</p>
                  </div>
                </div>
                <div className="mt-5 space-y-4">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-stone-500">Applications by month</h3>
                    {data.sellerApplications.monthly.length === 0 ? (
                      <p className="mt-2 text-sm text-stone-500">No seller applications yet.</p>
                    ) : (
                      <ul className="mt-2 space-y-2 text-sm">
                        {data.sellerApplications.monthly.map((row) => (
                          <li key={row.month} className="rounded-lg bg-stone-50 px-3 py-2">
                            <div className="flex items-center justify-between gap-2 font-semibold text-stone-800">
                              <span>{row.month}</span><span>{row.total} total</span>
                            </div>
                            <p className="mt-1 text-xs text-stone-600">Pending {row.pending} · Approved {row.approved} · Rejected {row.rejected}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-stone-500">Decisions by month</h3>
                    {data.sellerApplications.approvals.length === 0 ? (
                      <p className="mt-2 text-sm text-stone-500">No reviewed applications yet.</p>
                    ) : (
                      <ul className="mt-2 space-y-2 text-sm">
                        {data.sellerApplications.approvals.map((row) => (
                          <li key={row.month} className="flex items-center justify-between gap-2 rounded-lg bg-stone-50 px-3 py-2">
                            <span className="font-semibold text-stone-800">{row.month}</span>
                            <span className="text-xs text-stone-600">Approved {row.approved} · Rejected {row.rejected}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </Panel>
            </div>

            <Panel title="Per-seller totals" description="Total listings, orders received, and verified revenue for each seller." action={<Link href="/dashboard/admin/sellers" className="text-sm font-bold text-emerald-800 hover:underline">Manage sellers</Link>}>
              {data.sellerPerformance.length === 0 ? (
                <EmptyState>No seller accounts yet.</EmptyState>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="border-b border-stone-200 text-xs uppercase tracking-wide text-stone-500">
                      <tr>
                        <th className="px-2 py-3 font-bold">Seller</th>
                        <th className="px-2 py-3 font-bold">Status</th>
                        <th className="px-2 py-3 text-right font-bold">Listings</th>
                        <th className="px-2 py-3 text-right font-bold">Orders</th>
                        <th className="px-2 py-3 text-right font-bold">Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {data.sellerPerformance.map((seller) => (
                        <tr key={seller.id}>
                          <td className="px-2 py-3.5">
                            <span className="block font-semibold text-stone-900">{seller.businessName || seller.name}</span>
                            <span className="block text-xs text-stone-500">{seller.email}</span>
                          </td>
                          <td className="px-2 py-3.5">
                            {seller.sellerStatus ? <Pill tone={statusTone(seller.sellerStatus)}>{seller.sellerStatus}</Pill> : <span className="text-stone-500">Unset</span>}
                          </td>
                          <td className="px-2 py-3.5 text-right font-semibold tabular-nums">{seller.listings}</td>
                          <td className="px-2 py-3.5 text-right font-semibold tabular-nums">{seller.orders}</td>
                          <td className="px-2 py-3.5 text-right font-bold tabular-nums text-stone-950">{money(seller.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>
        )}
      </div>
    </main>
  );
}
