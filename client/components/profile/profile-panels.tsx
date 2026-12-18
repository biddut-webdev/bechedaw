"use client";

import Image from "next/image";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Spinner } from "@/components/feedback/spinner";
import { protectedApi } from "@/lib/protected-api";
import { toast } from "@/lib/toast";
import type { BusinessIdentity } from "@/lib/api";

type ProfileUser = BusinessIdentity & {
  phone?: string;
  address?: string | Record<string, unknown>;
  businessName?: string;
  businessDescription?: string;
};

type BuyerForm = {
  name: string;
  profileImage: string;
  phone: string;
  address: string;
};

type SellerForm = {
  businessName: string;
  businessDescription: string;
  phone: string;
  address: string;
  profileImage: string;
};

function displayAddress(address: ProfileUser["address"]): string {
  if (typeof address === "string") return address.trim() || "Not provided";
  if (address && typeof address === "object") {
    const values = Object.values(address).filter((value): value is string => typeof value === "string" && value.trim().length > 0);
    return values.length ? values.join(", ") : "Not provided";
  }
  return "Not provided";
}

function addressValue(address: ProfileUser["address"]): string {
  if (typeof address === "string") return address;
  const display = displayAddress(address);
  return display === "Not provided" ? "" : display;
}

function validateProfileImage(value: string, required: boolean): string {
  const trimmed = value.trim();
  if (!trimmed) return required ? "Profile image URL is required." : "";
  if (trimmed.length > 2048) return "Profile image URL must be 2,048 characters or fewer.";
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error();
  } catch {
    return "Enter a valid profile image URL (http:// or https://).";
  }
  return "";
}

function Avatar({ user, size = 64 }: { user: ProfileUser; size?: number }) {
  if (user.profileImage) {
    return <Image src={user.profileImage} alt="" width={size} height={size} unoptimized className="rounded-full object-cover" style={{ width: size, height: size }} />;
  }
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-emerald-100 font-extrabold text-emerald-900" style={{ width: size, height: size }}>
      {user.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-bold uppercase tracking-wider text-stone-500">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium text-stone-900">{children || "Not provided"}</dd>
    </div>
  );
}

function ErrorState({ message }: { message: string }) {
  return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{message}</p>;
}

function LoadingState({ label }: { label: string }) {
  return (
    <div role="status" className="rounded-2xl border border-stone-200 bg-white p-6">
      <Spinner label={label} />
    </div>
  );
}

function PageHeader({ kicker, title, description }: { kicker: string; title: string; description: string }) {
  return (
    <div>
      <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-800">{kicker}</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-stone-950 sm:text-4xl">{title}</h1>
      <p className="mt-2 max-w-2xl text-stone-600">{description}</p>
    </div>
  );
}

function PersonalDetails({ user }: { user: ProfileUser }) {
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
      <h2 className="text-lg font-bold text-stone-950">Personal details</h2>
      <dl className="mt-4 grid gap-4 sm:grid-cols-2">
        <Detail label="Name">{user.name}</Detail>
        <Detail label="Email">{user.email}</Detail>
        <Detail label="Phone number">{user.phone}</Detail>
        <Detail label="Address">{displayAddress(user.address)}</Detail>
      </dl>
    </section>
  );
}

const inputClass = "mt-1.5 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-normal text-stone-900 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100 disabled:opacity-60";

export function BuyerProfile() {
  const [profile, setProfile] = useState<ProfileUser | null>(null);
  const [form, setForm] = useState<BuyerForm>({ name: "", profileImage: "", phone: "", address: "" });
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  function syncForm(user: ProfileUser) {
    setForm({
      name: user.name ?? "",
      profileImage: user.profileImage ?? "",
      phone: user.phone ?? "",
      address: addressValue(user.address),
    });
  }

  useEffect(() => {
    let active = true;
    protectedApi<{ user: ProfileUser }>("/api/users/me")
      .then((data) => {
        if (!active) return;
        setProfile(data.user);
        syncForm(data.user);
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load your profile."); });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionError("");
    setNotice("");

    const name = form.name.trim();
    const validation = !name
      ? "Enter your name."
      : name.length > 100
        ? "Name must be 100 characters or fewer."
        : validateProfileImage(form.profileImage, false)
          || (form.phone.trim().length > 50 ? "Phone number must be 50 characters or fewer." : "")
          || (form.address.trim().length > 500 ? "Address must be 500 characters or fewer." : "");
    if (validation) {
      setActionError(validation);
      toast.error(validation);
      return;
    }

    setBusy(true);
    try {
      const result = await protectedApi<{ user: ProfileUser }>("/api/users/me", {
        method: "PATCH",
        body: JSON.stringify({
          name,
          profileImage: form.profileImage.trim(),
          phone: form.phone.trim(),
          address: form.address.trim(),
        }),
      });
      setProfile(result.user);
      syncForm(result.user);
      setNotice("Profile updated.");
      toast.success("Your profile has been updated.");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Your profile could not be updated.";
      setActionError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
      <PageHeader kicker="Buyer profile" title="Your profile information" description="Review and update your name, profile image, phone number, and address." />
      <div className="mt-7 space-y-5">
        {error && <ErrorState message={error} />}
        {!profile && !error && <LoadingState label="Loading your profile…" />}
        {profile && (
          <>
            <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-center gap-4">
                <Avatar user={{ ...profile, name: form.name || profile.name, profileImage: form.profileImage.trim() }} size={68} />
                <div className="min-w-0">
                  <h2 className="truncate text-xl font-extrabold text-stone-950">{form.name.trim() || profile.name}</h2>
                  <p className="mt-1 truncate text-sm text-stone-600">{profile.email}</p>
                  <span className="mt-2 inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold capitalize text-emerald-800">{profile.role}</span>
                </div>
              </div>
            </section>

            <div className="grid gap-5 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
              <PersonalDetails user={profile} />

              <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
                <h2 className="text-lg font-bold text-stone-950">Update profile</h2>
                <p className="mt-1 text-sm text-stone-600">These changes apply only to your own account.</p>
                <form onSubmit={submit} noValidate className="mt-5 grid gap-4">
                  <label className="block text-sm font-semibold text-stone-800">Name
                    <input required maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} disabled={busy} className={inputClass} />
                  </label>
                  <label className="block text-sm font-semibold text-stone-800">Profile image URL
                    <input type="url" maxLength={2048} placeholder="https://… (leave blank to use initials)" value={form.profileImage} onChange={(event) => setForm({ ...form, profileImage: event.target.value })} disabled={busy} className={inputClass} />
                    <span className="mt-1 block text-xs font-normal text-stone-500">Use an http:// or https:// image URL, or clear it to show your initials.</span>
                  </label>
                  <label className="block text-sm font-semibold text-stone-800">Phone number
                    <input maxLength={50} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} disabled={busy} className={inputClass} />
                  </label>
                  <label className="block text-sm font-semibold text-stone-800">Address
                    <textarea maxLength={500} rows={2} value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} disabled={busy} className={inputClass} />
                  </label>
                  {actionError && <ErrorState message={actionError} />}
                  {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">{notice}</p>}
                  <div className="flex flex-wrap items-center gap-3">
                    <button disabled={busy} className="inline-flex items-center justify-center rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-900 disabled:cursor-wait disabled:opacity-60">
                      {busy ? <Spinner label="Saving changes…" className="text-sm font-bold text-white" /> : "Save changes"}
                    </button>
                    <span className="text-xs text-stone-500">Name, profile image, phone, and address.</span>
                  </div>
                </form>
              </section>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

export function SellerProfile() {
  const [profile, setProfile] = useState<ProfileUser | null>(null);
  const [form, setForm] = useState<SellerForm>({ businessName: "", businessDescription: "", phone: "", address: "", profileImage: "" });
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  function syncForm(user: ProfileUser) {
    setForm({
      businessName: user.businessName ?? "",
      businessDescription: user.businessDescription ?? "",
      phone: user.phone ?? "",
      address: addressValue(user.address),
      profileImage: user.profileImage ?? "",
    });
  }

  useEffect(() => {
    let active = true;
    protectedApi<{ user: ProfileUser }>("/api/users/me")
      .then((data) => {
        if (!active) return;
        setProfile(data.user);
        syncForm(data.user);
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load your seller profile."); });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionError("");
    setNotice("");

    const businessName = form.businessName.trim();
    const businessDescription = form.businessDescription.trim();
    const validation = !businessName
      ? "Business name is required."
      : businessName.length > 120
        ? "Business name must be 120 characters or fewer."
        : !businessDescription
          ? "Business description is required."
          : businessDescription.length > 2000
            ? "Business description must be 2,000 characters or fewer."
            : validateProfileImage(form.profileImage, true)
              || (form.phone.trim().length > 50 ? "Phone number must be 50 characters or fewer." : "")
              || (form.address.trim().length > 500 ? "Address must be 500 characters or fewer." : "");
    if (validation) {
      setActionError(validation);
      toast.error(validation);
      return;
    }

    setBusy(true);
    try {
      const result = await protectedApi<{ user: ProfileUser }>("/api/users/me/seller-profile", {
        method: "PATCH",
        body: JSON.stringify({
          businessName,
          businessDescription,
          phone: form.phone.trim(),
          address: form.address.trim(),
          profileImage: form.profileImage.trim(),
        }),
      });
      setProfile(result.user);
      syncForm(result.user);
      setNotice("Seller profile updated.");
      toast.success("Your seller profile has been updated.");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Seller profile could not be updated.";
      setActionError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
      <PageHeader kicker="Seller profile" title="Business & personal details" description="Review your seller business information and update your business details, contact information, and profile image." />
      <div className="mt-7 space-y-5">
        {error && <ErrorState message={error} />}
        {!profile && !error && <LoadingState label="Loading your seller profile…" />}
        {profile && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
            <div className="space-y-5">
              <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
                <div className="flex flex-wrap items-center gap-4">
                  <Avatar user={profile} size={68} />
                  <div className="min-w-0">
                    <h2 className="truncate text-xl font-extrabold text-stone-950">{profile.businessName || profile.name}</h2>
                    <p className="mt-1 truncate text-sm text-stone-600">{profile.email}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">Seller</span>
                      {profile.sellerStatus && <span className="inline-flex rounded-full bg-stone-100 px-2.5 py-1 text-xs font-bold capitalize text-stone-700">{profile.sellerStatus}</span>}
                    </div>
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
                <h2 className="text-lg font-bold text-stone-950">Business information</h2>
                <dl className="mt-4 grid gap-4">
                  <Detail label="Business name">{profile.businessName}</Detail>
                  <Detail label="Business description">
                    <span className="whitespace-pre-line font-normal text-stone-700">{profile.businessDescription || "Not provided"}</span>
                  </Detail>
                </dl>
              </section>

              <PersonalDetails user={profile} />
            </div>

            <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="text-lg font-bold text-stone-950">Update seller profile</h2>
              <p className="mt-1 text-sm text-stone-600">These changes apply only to your own seller account.</p>
              <form onSubmit={submit} noValidate className="mt-5 grid gap-4">
                <label className="block text-sm font-semibold text-stone-800">Business name
                  <input required maxLength={120} value={form.businessName} onChange={(event) => setForm({ ...form, businessName: event.target.value })} disabled={busy} className={inputClass} />
                </label>
                <label className="block text-sm font-semibold text-stone-800">Business description
                  <textarea required maxLength={2000} rows={4} value={form.businessDescription} onChange={(event) => setForm({ ...form, businessDescription: event.target.value })} disabled={busy} className={inputClass} />
                </label>
                <label className="block text-sm font-semibold text-stone-800">Phone number
                  <input maxLength={50} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} disabled={busy} className={inputClass} />
                </label>
                <label className="block text-sm font-semibold text-stone-800">Address
                  <textarea maxLength={500} rows={2} value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} disabled={busy} className={inputClass} />
                </label>
                <label className="block text-sm font-semibold text-stone-800">Profile image URL
                  <input required maxLength={2048} type="url" value={form.profileImage} onChange={(event) => setForm({ ...form, profileImage: event.target.value })} disabled={busy} className={inputClass} />
                </label>
                {actionError && <ErrorState message={actionError} />}
                {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">{notice}</p>}
                <div className="flex flex-wrap items-center gap-3">
                  <button disabled={busy} className="inline-flex items-center justify-center rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-900 disabled:cursor-wait disabled:opacity-60">
                    {busy ? <Spinner label="Saving changes…" className="text-sm font-bold text-white" /> : "Save seller profile"}
                  </button>
                  <span className="text-xs text-stone-500">Business name, description, phone, address, and profile image.</span>
                </div>
              </form>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
