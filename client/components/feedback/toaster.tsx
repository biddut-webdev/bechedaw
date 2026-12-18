"use client";

import { useSyncExternalStore } from "react";
import {
  dismissToast,
  getToastsServerSnapshot,
  getToastsSnapshot,
  subscribeToasts,
  type ToastTone,
} from "@/lib/toast";

const toneClasses: Record<ToastTone, string> = {
  success: "border-emerald-700 bg-emerald-900 text-white",
  error: "border-red-700 bg-red-800 text-white",
  info: "border-stone-700 bg-stone-900 text-white",
};

const iconByTone: Record<ToastTone, string> = {
  success: "✓",
  error: "!",
  info: "i",
};

export function Toaster() {
  const toasts = useSyncExternalStore(subscribeToasts, getToastsSnapshot, getToastsServerSnapshot);

  return (
    <div aria-live="polite" aria-label="Notifications" className="pointer-events-none fixed inset-x-4 bottom-4 z-[100] flex flex-col items-end gap-2 sm:inset-x-auto sm:right-5 sm:w-96">
      {toasts.map((item) => (
        <div
          key={item.id}
          role={item.tone === "error" ? "alert" : "status"}
          className={`pointer-events-auto flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-xl ${toneClasses[item.tone]}`}
        >
          <span aria-hidden="true" className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white/15 text-xs font-black">
            {iconByTone[item.tone]}
          </span>
          <p className="min-w-0 flex-1 break-words font-semibold leading-5">{item.message}</p>
          <button
            type="button"
            onClick={() => dismissToast(item.id)}
            aria-label="Dismiss notification"
            className="shrink-0 rounded-md px-1.5 py-0.5 text-base leading-none text-white/80 transition hover:bg-white/15 hover:text-white"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
