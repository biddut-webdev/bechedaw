import { authClient } from "./auth-client";

export interface BusinessIdentity {
  id: string;
  name: string;
  email: string;
  profileImage: string;
  role: "admin" | "user" | "seller";
  sellerStatus?: "pending" | "approved" | "rejected";
  identityVerificationStatus?: "unverified" | "verified";
  phone?: string;
  address?: string | Record<string, unknown>;
  businessName?: string;
  businessDescription?: string;
}

const apiOrigin = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";

export async function getBusinessIdentity(): Promise<BusinessIdentity> {
  const { data, error } = await authClient.token();
  if (error || !data?.token) throw new Error("Your session has expired. Please sign in again.");

  const response = await fetch(`${apiOrigin}/api/users/me`, {
    headers: { Authorization: `Bearer ${data.token}` },
    credentials: "include",
    cache: "no-store",
  });

  if (!response.ok) {
    const result = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(result?.error ?? "Could not verify your account.");
  }

  const result = (await response.json()) as { user: BusinessIdentity };
  return result.user;
}
