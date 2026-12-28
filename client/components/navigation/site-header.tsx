"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { getBusinessIdentity, type BusinessIdentity } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { toast } from "@/lib/toast";

const publicLinks = [
  { label: "Home", href: "/" },
  { label: "Browse listings", href: "/browse" },
  { label: "Categories", href: "/categories" },
  { label: "AI Assistant", href: "/assistant" },
  { label: "About us", href: "/about" },
  { label: "Contact", href: "/contact" },
];

const accountLinks = {
  myListings: "/dashboard/seller/listings",
  myOrders: "/dashboard/user/orders",
  profileSettings: "/dashboard/user/profile",
};

function dashboardPath(role: BusinessIdentity["role"]): string {
  return `/dashboard/${role}`;
}

export function SiteHeader() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [identity, setIdentity] = useState<BusinessIdentity | null>(null);
  const [identityError, setIdentityError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (profileMenuRef.current?.contains(target)) return;
      setMenuOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!mobileOpen) return;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (mobileMenuRef.current?.contains(target) || mobileMenuButtonRef.current?.contains(target)) return;
      setMobileOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileOpen(false);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileOpen]);

  useEffect(() => {
    if (!session) return;

    let active = true;
    getBusinessIdentity()
      .then((user) => {
        if (active) setIdentity(user);
      })
      .catch((error: unknown) => {
        if (active) setIdentityError(error instanceof Error ? error.message : "Profile unavailable.");
      });
    return () => { active = false; };
  }, [session]);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const query = String(data.get("q") ?? "").trim();
    router.push(query ? `/browse?q=${encodeURIComponent(query)}` : "/browse");
    setMobileOpen(false);
  }

  async function logout() {
    setSigningOut(true);
    const result = await authClient.signOut();
    if (result.error) {
      setIdentityError("Could not sign out. Please try again.");
      toast.error("Could not sign out. Please try again.");
      setSigningOut(false);
      return;
    }
    setIdentity(null);
    toast.success("Signed out.");
    router.push("/");
    router.refresh();
  }

  const currentIdentity = session?.user.id === identity?.id ? identity : null;
  const dashboard = currentIdentity ? dashboardPath(currentIdentity.role) : "/login";

  return (
    <header className="sticky top-0 z-50 border-b border-stone-200/80 bg-[#fffdf9]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center gap-5 px-4 py-3 sm:px-6 lg:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="Bechedaw.com home">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-800 text-lg font-black text-white shadow-sm">b.</span>
          <span className="text-lg font-extrabold tracking-tight text-stone-900">Bechedaw<span className="text-emerald-800">.com</span></span>
        </Link>

        <nav aria-label="Main navigation" className="hidden items-center gap-5 xl:flex">
          {publicLinks.map((link) => (
            <Link key={link.href} href={link.href} className="whitespace-nowrap text-sm font-semibold text-stone-600 transition hover:text-emerald-800">
              {link.label}
            </Link>
          ))}
        </nav>

        <form onSubmit={search} role="search" className="ml-auto hidden min-w-40 max-w-xs flex-1 items-center rounded-full border border-stone-200 bg-white px-4 focus-within:border-emerald-700 lg:flex">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-stone-400" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></svg>
          <input name="q" aria-label="Search listings" placeholder="Find something good…" className="min-w-0 flex-1 bg-transparent px-2 py-2.5 text-sm outline-none placeholder:text-stone-400" />
          <button aria-label="Search" className="sr-only">Search</button>
        </form>

        <div className="hidden items-center gap-2 sm:flex">
          {isPending || (session && !currentIdentity) ? (
            <span className="h-9 w-24 animate-pulse rounded-full bg-stone-200" aria-label="Loading account" />
          ) : currentIdentity ? (
            <div ref={profileMenuRef} className="relative">
              <button type="button" onClick={() => setMenuOpen((open) => !open)} aria-expanded={menuOpen} aria-haspopup="menu" className="flex items-center gap-2 rounded-full border border-stone-200 bg-white p-1 pr-3 text-left hover:border-emerald-700">
                <HeaderAvatar identity={currentIdentity} />
                <span className="max-w-28 truncate text-sm font-semibold text-stone-800">{currentIdentity.name}</span>
                <span aria-hidden="true" className="text-xs text-stone-500">⌄</span>
              </button>
              {menuOpen && <ProfileMenu identity={currentIdentity} dashboard={dashboard} logout={logout} signingOut={signingOut} error={identityError} close={() => setMenuOpen(false)} />}
            </div>
          ) : (
            <>
              <Link href="/login" className="rounded-full px-4 py-2 text-sm font-bold text-stone-700 transition hover:bg-stone-100">Log in</Link>
              <Link href="/register" className="rounded-full bg-emerald-800 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900">Register</Link>
            </>
          )}
        </div>

        <button ref={mobileMenuButtonRef} type="button" aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"} aria-expanded={mobileOpen} onClick={() => setMobileOpen((open) => !open)} className="ml-auto grid h-10 w-10 place-items-center rounded-full border border-stone-200 text-stone-800 hover:bg-stone-100 xl:hidden">
          {mobileOpen ? <span aria-hidden="true" className="text-2xl leading-none">×</span> : <span aria-hidden="true" className="text-xl leading-none">☰</span>}
        </button>
      </div>

      {mobileOpen && (
        <div ref={mobileMenuRef} className="border-t border-stone-200 bg-[#fffdf9] px-4 pb-5 pt-4 xl:hidden">
          <form onSubmit={search} role="search" className="mb-4 flex items-center rounded-xl border border-stone-200 bg-white px-3">
            <input name="q" aria-label="Search listings" placeholder="Search listings" className="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none" />
            <button aria-label="Search" className="text-emerald-800">⌕</button>
          </form>
          <nav aria-label="Mobile navigation" className="grid gap-1">
            {publicLinks.map((link) => <Link key={link.href} href={link.href} onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-100">{link.label}</Link>)}
            {isPending || (session && !currentIdentity) ? <span className="m-2 h-9 animate-pulse rounded-lg bg-stone-200" /> : currentIdentity ? (
              <>
                <Link href={dashboard} onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-100">Dashboard</Link>
                {currentIdentity.role === "seller" && <Link href={accountLinks.myListings} onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-100">My Listings</Link>}
                <Link href={accountLinks.myOrders} onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-100">My Orders</Link>
                <Link href={accountLinks.profileSettings} onClick={() => setMobileOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-100">Profile Settings</Link>
                {identityError && <p role="alert" className="px-3 py-2 text-sm text-red-700">{identityError}</p>}
                <button type="button" disabled={signingOut} onClick={logout} className="rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-red-700 hover:bg-red-50">{signingOut ? "Signing out…" : "Log out"}</button>
              </>
            ) : (
              <div className="mt-2 flex gap-2 border-t border-stone-200 pt-4">
                <Link href="/login" onClick={() => setMobileOpen(false)} className="flex-1 rounded-full border border-stone-300 px-4 py-2.5 text-center text-sm font-bold">Log in</Link>
                <Link href="/register" onClick={() => setMobileOpen(false)} className="flex-1 rounded-full bg-emerald-800 px-4 py-2.5 text-center text-sm font-bold text-white">Register</Link>
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}

function HeaderAvatar({ identity }: { identity: BusinessIdentity }) {
  const [failed, setFailed] = useState(false);
  if (identity.profileImage && !failed) {
    return (
      <Image
        src={identity.profileImage}
        alt=""
        width={34}
        height={34}
        unoptimized
        onError={() => setFailed(true)}
        className="h-[34px] w-[34px] rounded-full object-cover"
      />
    );
  }
  return (
    <span aria-hidden="true" className="grid h-[34px] w-[34px] place-items-center rounded-full bg-emerald-100 text-sm font-extrabold text-emerald-900">
      {identity.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function ProfileMenu({ identity, dashboard, logout, signingOut, error, close }: {
  identity: BusinessIdentity;
  dashboard: string;
  logout: () => void;
  signingOut: boolean;
  error: string;
  close: () => void;
}) {
  return (
    <div role="menu" className="absolute right-0 top-12 z-50 w-56 rounded-2xl border border-stone-200 bg-white p-2 shadow-xl">
      <p className="truncate px-3 py-2 text-xs text-stone-500">{identity.email}</p>
      <MenuLink href={dashboard} onClick={close}>Dashboard</MenuLink>
      {identity.role === "seller" && <MenuLink href={accountLinks.myListings} onClick={close}>My Listings</MenuLink>}
      <MenuLink href={accountLinks.myOrders} onClick={close}>My Orders</MenuLink>
      <MenuLink href={accountLinks.profileSettings} onClick={close}>Profile Settings</MenuLink>
      {error && <p role="alert" className="px-3 py-2 text-xs text-red-700">{error}</p>}
      <button role="menuitem" type="button" disabled={signingOut} onClick={logout} className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">{signingOut ? "Signing out…" : "Log out"}</button>
    </div>
  );
}

function MenuLink({ href, children, onClick }: { href: string; children: React.ReactNode; onClick: () => void }) {
  return <Link role="menuitem" href={href} onClick={onClick} className="block rounded-lg px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100">{children}</Link>;
}
