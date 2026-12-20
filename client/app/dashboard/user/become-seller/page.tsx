"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApplicationPanel } from "@/components/seller-applications/application-panel";
import { ProtectedRoute } from "@/components/auth/protected-route";
import { Spinner } from "@/components/feedback/spinner";
import { getBusinessIdentity, type BusinessIdentity } from "@/lib/api";
import { authClient } from "@/lib/auth-client";

export default function UserBecomeSellerPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [identity, setIdentity] = useState<BusinessIdentity | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!session) return;
    let active = true;
    getBusinessIdentity().then((businessIdentity) => {
      if (!active) return;
      setIdentity(businessIdentity);
      if (businessIdentity.role === "seller" && businessIdentity.sellerStatus === "approved") {
        router.replace("/dashboard/seller");
      }
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "Could not verify your account.");
    });
    return () => { active = false; };
  }, [router, session]);

  if (isPending || (session && !identity && !error)) {
    return (
      <main role="status" className="flex min-h-screen items-center justify-center bg-[#fffdf9] px-5">
        <div className="rounded-2xl border border-stone-200 bg-white px-6 py-5 shadow-sm">
          <Spinner label="Checking your account..." />
        </div>
      </main>
    );
  }
  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#fffdf9] px-5">
        <p role="alert" className="max-w-md rounded-2xl border border-red-200 bg-white p-6 text-red-800 shadow-sm">{error}</p>
      </main>
    );
  }

  return <ProtectedRoute role={["user", "seller"]}><div className="mx-auto max-w-4xl px-4 py-7 sm:px-6 lg:px-8"><ApplicationPanel /></div></ProtectedRoute>;
}
