import { authClient } from "./auth-client";
import { readJsonResponse } from "./json-response";

const apiOrigin = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";

export async function protectedApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { data, error } = await authClient.token();
  if (error || !data?.token) throw new Error("Your session has expired. Please sign in again.");

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${data.token}`);
  if (init.body && !(init.body instanceof FormData) && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  const response = await fetch(`${apiOrigin}${path}`, { ...init, headers, cache: "no-store" });
  if (!response.ok) {
    const result = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(result?.error ?? "The request could not be completed.");
  }
  return readJsonResponse<T>(response);
}

export async function protectedFile(path: string): Promise<Blob> {
  const { data, error } = await authClient.token();
  if (error || !data?.token) throw new Error("Your session has expired. Please sign in again.");
  const response = await fetch(`${apiOrigin}${path}`, {
    headers: { Authorization: `Bearer ${data.token}` },
    cache: "no-store",
  });
  if (!response.ok) {
    const result = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(result?.error ?? "The document could not be downloaded.");
  }
  return response.blob();
}
