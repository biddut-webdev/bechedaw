"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/feedback/spinner";
import { protectedApi } from "@/lib/protected-api";

type Notification = {
  id: string;
  type: string;
  title: string;
  message: string;
  createdAt: string;
  link: string;
};

const toneByType: Record<string, string> = {
  "listing-approved": "bg-emerald-100 text-emerald-900",
  "application-approved": "bg-emerald-100 text-emerald-900",
  "payment-successful": "bg-emerald-100 text-emerald-900",
  "listing-rejected": "bg-red-100 text-red-800",
  "application-rejected": "bg-red-100 text-red-800",
  "new-order": "bg-amber-100 text-amber-900",
};

const iconByType: Record<string, string> = {
  "listing-approved": "✓",
  "listing-rejected": "×",
  "application-approved": "✓",
  "application-rejected": "×",
  "new-order": "🛍",
  "payment-successful": "✓",
};

function formatWhen(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const data = await protectedApi<{ notifications: Notification[] }>("/api/notifications");
      setNotifications(data.notifications);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Notifications could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    protectedApi<{ notifications: Notification[] }>("/api/notifications")
      .then((data) => { if (active) setNotifications(data.notifications); })
      .catch(() => { if (active) setNotifications([]); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const count = notifications?.length ?? 0;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={`Notifications${count ? `, ${count} recent` : ""}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen((value) => !value);
          if (!open) void load();
        }}
        className="relative grid h-10 w-10 place-items-center rounded-xl border border-stone-200 bg-white text-stone-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-900"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
        {count > 0 && (
          <span aria-hidden="true" className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-emerald-800 px-1.5 py-0.5 text-[10px] font-black leading-4 text-white">
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>

      {open && (
        <div role="dialog" aria-label="Notifications" className="absolute right-0 top-12 z-50 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl">
          <div className="flex items-center justify-between gap-3 border-b border-stone-100 px-4 py-3">
            <div>
              <p className="text-sm font-extrabold text-stone-950">Notifications</p>
              <p className="text-xs text-stone-500">Approvals, orders, and payments</p>
            </div>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-bold text-stone-700 transition hover:bg-stone-50 disabled:opacity-50"
            >
              Refresh
            </button>
          </div>
          <div className="max-h-96 overflow-y-auto">
            {loading && !notifications && <div className="px-4 py-6"><Spinner label="Loading notifications…" /></div>}
            {error && (
              <div role="alert" className="m-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                <p>{error}</p>
                <button type="button" onClick={() => void load()} className="mt-2 font-bold underline">Try again</button>
              </div>
            )}
            {!error && notifications?.length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-stone-600">You have no notifications yet. Updates about approvals, orders, and payments will appear here.</p>
            )}
            {!!notifications?.length && (
              <ul className="divide-y divide-stone-100">
                {notifications.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.link}
                      onClick={() => setOpen(false)}
                      className="flex gap-3 px-4 py-3 transition hover:bg-stone-50"
                    >
                      <span aria-hidden="true" className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-black ${toneByType[item.type] ?? "bg-stone-100 text-stone-700"}`}>
                        {iconByType[item.type] ?? "•"}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                          <span className="text-sm font-bold text-stone-900">{item.title}</span>
                          <span className="text-[11px] text-stone-500">{formatWhen(item.createdAt)}</span>
                        </span>
                        <span className="mt-0.5 block text-xs leading-5 text-stone-600">{item.message}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
