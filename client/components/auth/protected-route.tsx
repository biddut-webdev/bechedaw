"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { NotificationBell } from "@/components/feedback/notification-bell";
import { Spinner } from "@/components/feedback/spinner";
import { getBusinessIdentity, type BusinessIdentity } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { toast } from "@/lib/toast";

type ProtectedRouteProps = {
  role: "admin" | "user" | "seller" | Array<"admin" | "user" | "seller">;
  children: React.ReactNode;
};

type NavLink = { label: string; href: string };

const navLinks: Record<BusinessIdentity["role"], NavLink[]> = {
  user: [
    { label: "Overview", href: "/dashboard/user" },
    { label: "My Orders", href: "/dashboard/user/orders" },
    { label: "My Reviews", href: "/dashboard/user/reviews" },
    { label: "My Wishlist", href: "/dashboard/user/wishlist" },
    { label: "My Profile", href: "/dashboard/user/profile" },
    { label: "Become a Seller", href: "/dashboard/user/become-seller" },
    { label: "Browse Listings", href: "/browse" },
  ],
  seller: [
    { label: "Overview", href: "/dashboard/seller" },
    { label: "My Listings", href: "/dashboard/seller/listings" },
    { label: "Create Listing", href: "/dashboard/seller/listings/create" },
    { label: "My Sales", href: "/dashboard/seller/sales" },
    { label: "My Purchases", href: "/dashboard/seller/purchases" },
    { label: "My Reviews", href: "/dashboard/user/reviews" },
    { label: "My Wishlist", href: "/dashboard/user/wishlist" },
    { label: "My Profile", href: "/dashboard/seller/profile" },
  ],
  admin: [
    { label: "Overview", href: "/dashboard/admin" },
    { label: "Users", href: "/dashboard/admin/users" },
    { label: "Sellers", href: "/dashboard/admin/sellers" },
    { label: "Listings", href: "/dashboard/admin/listings" },
    { label: "Categories", href: "/dashboard/admin/categories" },
    { label: "Orders", href: "/dashboard/admin/orders" },
    { label: "Transactions", href: "/dashboard/admin/transactions" },
    { label: "Reviews", href: "/dashboard/admin/reviews" },
  ],
};

const roleLabels: Record<BusinessIdentity["role"], string> = {
  user: "Buyer",
  seller: "Seller",
  admin: "Administrator",
};

const navigationLabels: Record<BusinessIdentity["role"], string> = {
  user: "Buyer navigation",
  seller: "Seller navigation",
  admin: "Admin navigation",
};

export function ProtectedRoute({ role, children }: ProtectedRouteProps) {
  const router = useRouter();
  const { data: session, isPending, error: sessionError } = authClient.useSession();
  const [identity, setIdentity] = useState<BusinessIdentity | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (isPending) return;
    if (!session) {
      router.replace("/login");
      return;
    }

    let active = true;
    getBusinessIdentity()
      .then((user) => {
        if (active) setIdentity(user);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not verify account access.");
      });

    return () => { active = false; };
  }, [isPending, router, session]);

  if (isPending) return <AuthLoading text="Checking your session…" />;
  if (sessionError) return <AuthMessage text="Could not restore your session. Please sign in again." />;
  if (!session) return <AuthLoading text="Redirecting to sign in…" />;
  if (error) return <AuthMessage text={error} />;
  if (!identity) return <AuthLoading text="Verifying your account access…" />;

  if (identity.role === "seller" && identity.sellerStatus !== "approved" && role === "seller") {
    return (
      <DashboardShell identity={identity}>
        <section className="mx-auto max-w-2xl rounded-2xl border border-amber-200 bg-amber-50 p-7">
          <p className="text-xs font-extrabold uppercase tracking-widest text-amber-800">Seller approval pending</p>
          <h1 className="mt-2 text-2xl font-bold text-stone-950">Seller account pending approval</h1>
          <p className="mt-2 text-stone-700">You can sign in, but seller-only access is available after approval.</p>
        </section>
      </DashboardShell>
    );
  }

  if (!(Array.isArray(role) ? role.includes(identity.role) : identity.role === role)) {
    return <AuthMessage text="This account does not have access to this page." />;
  }

  return <DashboardShell identity={identity}>{children}</DashboardShell>;
}

function DashboardShell({ identity, children }: { identity: BusinessIdentity; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  async function logout() {
    setBusy(true);
    setError("");
    const result = await authClient.signOut();
    if (result.error) {
      setError("Could not sign out. Please try again.");
      toast.error("Could not sign out. Please try again.");
      setBusy(false);
      return;
    }
    toast.success("Signed out.");
    router.replace("/login");
    router.refresh();
  }

  const links = identity.role === "seller" && identity.sellerStatus !== "approved"
    ? [...navLinks.seller, { label: "Seller application", href: "/dashboard/user/become-seller" }]
    : navLinks[identity.role];

  return (
    <div className="min-h-screen bg-[#fffdf9] text-stone-900 lg:flex">
      <aside className="hidden w-72 shrink-0 border-r border-stone-200 bg-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <SidebarContent identity={identity} links={links} pathname={pathname} onNavigate={() => undefined} />
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close dashboard navigation"
            onClick={() => setSidebarOpen(false)}
            className="absolute inset-0 bg-stone-950/40"
          />
          <aside className="relative flex h-full w-72 max-w-[85vw] flex-col border-r border-stone-200 bg-white shadow-2xl">
            <SidebarContent identity={identity} links={links} pathname={pathname} onNavigate={() => setSidebarOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-stone-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label={sidebarOpen ? "Close dashboard navigation" : "Open dashboard navigation"}
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen((open) => !open)}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-stone-200 text-stone-800 hover:bg-stone-50 lg:hidden"
            >
              <span aria-hidden="true" className="text-lg leading-none">☰</span>
            </button>
            <div className="min-w-0">
              <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-800">{roleLabels[identity.role]} dashboard</p>
              <p className="truncate font-bold text-stone-900">{identity.name}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <NotificationBell />
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-stone-800">{identity.name}</p>
              <p className="text-xs text-stone-500">{roleLabels[identity.role]}</p>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              disabled={busy}
              className="inline-flex items-center rounded-xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50 disabled:cursor-wait disabled:opacity-60 sm:px-4"
            >
              {busy ? <Spinner label="Signing out…" className="text-sm font-semibold text-stone-700" /> : "Sign out"}
            </button>
          </div>
        </header>
        {error && <p role="alert" className="mx-4 mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 sm:mx-6">{error}</p>}
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}

function SidebarContent({ identity, links, pathname, onNavigate }: {
  identity: BusinessIdentity;
  links: NavLink[];
  pathname: string;
  onNavigate: () => void;
}) {
  return (
    <>
      <div className="border-b border-stone-100 p-5">
        <Link href="/" onClick={onNavigate} className="block text-lg font-extrabold tracking-tight text-stone-950">
          Bechedaw<span className="text-emerald-700">.com</span>
        </Link>
        <p className="mt-1 text-xs text-stone-500">Give good things another story</p>
      </div>

      <div className="border-b border-stone-100 p-5">
        <div className="flex items-center gap-3">
          <SidebarAvatar identity={identity} />
          <div className="min-w-0">
            <p className="truncate font-bold text-stone-900">{identity.name}</p>
            <p className="truncate text-xs text-stone-500">{identity.email}</p>
          </div>
        </div>
        <span className="mt-3 inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">
          {roleLabels[identity.role]}{identity.role === "seller" && identity.sellerStatus ? ` · ${identity.sellerStatus}` : ""}
        </span>
      </div>

      <nav aria-label={navigationLabels[identity.role]} className="flex-1 overflow-y-auto p-4">
        <ul className="space-y-1">
          {links.map((link) => {
            const exact = link.href === `/dashboard/${identity.role}`;
            const active = pathname === link.href || (!exact && pathname.startsWith(`${link.href}/`));
            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={`block rounded-xl px-3 py-2.5 text-sm font-semibold transition ${active ? "bg-emerald-800 text-white shadow-sm" : "text-stone-700 hover:bg-stone-100 hover:text-stone-950"}`}
                >
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-stone-100 p-4 text-xs text-stone-500">
        Signed in as {roleLabels[identity.role].toLowerCase()}
      </div>
    </>
  );
}

function SidebarAvatar({ identity }: { identity: BusinessIdentity }) {
  const [failed, setFailed] = useState(false);
  if (identity.profileImage && !failed) {
    return (
      <Image
        src={identity.profileImage}
        alt=""
        width={44}
        height={44}
        unoptimized
        onError={() => setFailed(true)}
        className="h-11 w-11 rounded-full object-cover"
      />
    );
  }
  return (
    <span aria-hidden="true" className="grid h-11 w-11 place-items-center rounded-full bg-emerald-100 font-bold text-emerald-900">
      {identity.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function AuthLoading({ text }: { text: string }) {
  return (
    <main role="status" className="flex min-h-screen items-center justify-center bg-[#fffdf9] px-5">
      <div className="rounded-2xl border border-stone-200 bg-white px-6 py-5 shadow-sm">
        <Spinner label={text} />
      </div>
    </main>
  );
}

function AuthMessage({ text }: { text: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#fffdf9] px-5">
      <div role="alert" className="max-w-md rounded-2xl border border-red-200 bg-white p-7 text-red-900 shadow-sm">{text}</div>
    </main>
  );
}
