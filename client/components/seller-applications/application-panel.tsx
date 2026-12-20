"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Spinner } from "@/components/feedback/spinner";
import { protectedApi } from "@/lib/protected-api";
import { toast } from "@/lib/toast";

type Application = {
  id: string;
  businessName: string;
  businessDescription: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  reviewedAt?: string;
};

const allowedDocumentTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);
const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const statusTone: Record<Application["status"], string> = {
  pending: "bg-amber-50 text-amber-900 border-amber-200",
  approved: "bg-emerald-50 text-emerald-900 border-emerald-200",
  rejected: "bg-red-50 text-red-800 border-red-200",
};
const inputClass = "mt-1.5 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-normal text-stone-900 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100 disabled:opacity-60";

export function ApplicationPanel() {
  const [application, setApplication] = useState<Application | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [businessDescription, setBusinessDescription] = useState("");
  const [document, setDocument] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    protectedApi<{ application: Application | null }>("/api/seller-applications/me")
      .then((result) => { if (active) { setApplication(result.application); setLoaded(true); } })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : "Application status is unavailable.";
        setLoadError(message);
        setLoaded(true);
        toast.error(message);
      });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    const name = businessName.trim();
    const description = businessDescription.trim();
    const validation = !name
      ? "Business name is required."
      : name.length > 120
        ? "Business name must be 120 characters or fewer."
        : !description
          ? "Business description is required."
          : description.length > 2000
            ? "Business description must be 2,000 characters or fewer."
            : !document
              ? "Select a PDF, JPEG, or PNG document."
              : !allowedDocumentTypes.has(document.type)
                ? "Upload a PDF, JPEG, or PNG document."
                : document.size === 0
                  ? "The selected document is empty."
                  : document.size > MAX_DOCUMENT_BYTES
                    ? "The document must be 5 MB or smaller."
                    : "";
    if (validation) {
      setError(validation);
      toast.error(validation);
      return;
    }
    if (!document) return;

    setBusy(true);
    try {
      const contentBase64 = await readAsBase64(document);
      const result = await protectedApi<{ application: Application }>("/api/seller-applications", {
        method: "POST",
        body: JSON.stringify({
          businessName: name,
          businessDescription: description,
          document: { contentType: document.type, contentBase64 },
        }),
      });
      setApplication(result.application);
      setSuccess("Your seller application was submitted for review.");
      toast.success("Your seller application was submitted for review.");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "The application could not be submitted.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  if (!loaded) {
    return (
      <div role="status" className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <Spinner label="Loading your seller application…" />
      </div>
    );
  }
  if (loadError) return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{loadError}</p>;
  if (application && application.status !== "rejected") {
    return (
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-800">Seller application</p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-stone-950 sm:text-3xl">{application.businessName}</h1>
        <p className="mt-2 whitespace-pre-line text-stone-600">{application.businessDescription}</p>
        <p className={`mt-5 rounded-xl border p-4 text-sm font-semibold capitalize ${statusTone[application.status]}`}>
          Status: {application.status}
        </p>
        {application.status === "pending" && <p className="mt-3 text-sm text-stone-600">An administrator will review your application. You will see updates in your notifications.</p>}
        {success && <p role="status" className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">{success}</p>}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
      <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-800">Seller application</p>
      {application?.status === "rejected" && <p role="status" className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-800">Your previous application was rejected. You may submit a new application.</p>}
      <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-stone-950 sm:text-3xl">Tell us about your business</h1>
      <p className="mt-2 max-w-2xl text-stone-600">Share your business details and a NID or business document. An administrator will review your application.</p>
      <form onSubmit={submit} noValidate className="mt-6 max-w-2xl space-y-5">
        <label className="block text-sm font-semibold text-stone-800">Business name
          <input required maxLength={120} value={businessName} onChange={(event) => setBusinessName(event.target.value)} disabled={busy} className={inputClass} />
        </label>
        <label className="block text-sm font-semibold text-stone-800">Business description
          <textarea required maxLength={2000} rows={5} value={businessDescription} onChange={(event) => setBusinessDescription(event.target.value)} disabled={busy} className={inputClass} />
        </label>
        <label className="block text-sm font-semibold text-stone-800">NID or business document
          <input required type="file" accept="application/pdf,image/jpeg,image/png" onChange={(event) => setDocument(event.target.files?.[0] ?? null)} disabled={busy} className="mt-1.5 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:font-bold file:text-emerald-900" />
          <span className="mt-1 block text-xs font-normal text-stone-500">PDF, JPEG, or PNG; maximum size 5 MB. Only you and administrators can retrieve it.</span>
          {document && <span className="mt-1 block text-xs font-normal text-stone-600">Selected: {document.name} ({(document.size / 1024).toFixed(0)} KB)</span>}
        </label>
        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">{success}</p>}
        <button disabled={busy} className="inline-flex items-center justify-center rounded-xl bg-emerald-800 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:cursor-wait disabled:opacity-60">
          {busy ? <Spinner label="Submitting application…" className="text-sm font-bold text-white" /> : "Submit application"}
        </button>
      </form>
    </div>
  );
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("The selected document could not be read."));
    reader.onload = () => {
      const value = reader.result;
      if (typeof value !== "string" || !value.includes(",")) { reject(new Error("The selected document could not be read.")); return; }
      resolve(value.slice(value.indexOf(",") + 1));
    };
    reader.readAsDataURL(file);
  });
}
