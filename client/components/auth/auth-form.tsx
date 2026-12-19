"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { Spinner } from "@/components/feedback/spinner";
import { getBusinessIdentity } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { toast } from "@/lib/toast";

type AuthFormProps = { mode: "login" | "register" };

function validateRegistration(values: { name: string; email: string; password: string; profileImage: string }): string {
  if (!values.name.trim()) return "Enter your name.";
  if (values.name.trim().length > 100) return "Name must be 100 characters or fewer.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) return "Enter a valid email address.";
  if (values.password.length < 6 || !/[A-Z]/.test(values.password) || !/[a-z]/.test(values.password)) {
    return "Password must be at least 6 characters and include uppercase and lowercase letters.";
  }
  const image = values.profileImage.trim();
  if (!image) return "A profile image URL is required.";
  try {
    const url = new URL(image);
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error();
  } catch {
    return "Enter a valid profile image URL (http:// or https://).";
  }
  return "";
}

export function AuthForm({ mode }: AuthFormProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profileImage, setProfileImage] = useState("");
  const [accountType, setAccountType] = useState<"buyer" | "seller">("buyer");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const registering = mode === "register";
    const validation = registering
      ? validateRegistration({ name, email, password, profileImage })
      : !email.trim()
        ? "Enter your email address."
        : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
          ? "Enter a valid email address."
          : !password
            ? "Enter your password."
            : "";
    if (validation) {
      setError(validation);
      setMessage("");
      toast.error(validation);
      return;
    }

    setBusy(true);
    setError("");
    setMessage("");

    try {
      const result = mode === "register"
        ? await authClient.signUp.email({ name: name.trim(), email: email.trim(), password, image: profileImage.trim(), accountType })
        : await authClient.signIn.email({ email: email.trim(), password });

      if (result.error) {
        const failure = mode === "login" ? "Email or password is incorrect." : result.error.message ?? "Could not create the account.";
        setError(failure);
        toast.error(failure);
        return;
      }

      if (mode === "register") setMessage("Account created. Checking your account access…");
      toast.success(mode === "register" ? "Account created. Welcome to Bechedaw!" : "Signed in successfully.");
      const identity = await getBusinessIdentity();
      const destination = identity.role === "seller"
        ? "/dashboard/seller"
        : identity.role === "admin"
          ? "/dashboard/admin"
          : "/dashboard/user";
      window.location.assign(destination);
    } catch (cause) {
      const failure = cause instanceof Error ? cause.message : "Authentication failed. Please try again.";
      setError(failure);
      toast.error(failure);
    } finally {
      setBusy(false);
    }
  }

  const registering = mode === "register";
  const inputClass = "mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-stone-900 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100 disabled:opacity-60";

  return (
    <main className="mx-auto flex min-h-screen max-w-lg items-center px-5 py-12">
      <section className="w-full rounded-2xl border border-stone-200 bg-white p-7 shadow-sm sm:p-9">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-bold text-emerald-800">
          <span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-800 text-xs font-black text-white">b.</span>
          Bechedaw.com
        </Link>
        <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-stone-950">
          {registering ? "Create your account" : "Welcome back"}
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          {registering ? "Join as a buyer or start as a seller." : "Sign in with your email and password."}
        </p>

        <form className="mt-7 space-y-4" onSubmit={submit} noValidate>
          {registering && (
            <>
              <label className="block text-sm font-semibold text-stone-800">
                Name
                <input required autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} disabled={busy} className={inputClass} />
              </label>
              <label className="block text-sm font-semibold text-stone-800">
                Profile image URL
                <input required type="url" placeholder="https://…" value={profileImage} onChange={(event) => setProfileImage(event.target.value)} disabled={busy} className={inputClass} />
              </label>
              <label className="block text-sm font-semibold text-stone-800">
                I want to
                <select value={accountType} onChange={(event) => setAccountType(event.target.value as "buyer" | "seller")} disabled={busy} className={inputClass}>
                  <option value="buyer">Buy (Buyer)</option>
                  <option value="seller">Sell (Seller — approval required)</option>
                </select>
              </label>
            </>
          )}
          <label className="block text-sm font-semibold text-stone-800">
            Email
            <input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} disabled={busy} className={inputClass} />
          </label>
          <label className="block text-sm font-semibold text-stone-800">
            Password
            <input required type="password" autoComplete={registering ? "new-password" : "current-password"} minLength={registering ? 6 : undefined} value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} className={inputClass} />
            {registering && <span className="mt-1 block text-xs font-normal text-stone-500">At least 6 characters, with uppercase and lowercase letters.</span>}
          </label>

          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          {message && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{message}</p>}
          <button disabled={busy} className="flex w-full items-center justify-center rounded-xl bg-emerald-800 px-4 py-3 font-bold text-white transition hover:bg-emerald-900 disabled:cursor-wait disabled:opacity-60">
            {busy ? <Spinner label={registering ? "Creating account…" : "Signing in…"} className="text-sm font-bold text-white" /> : registering ? "Create account" : "Sign in"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-stone-600">
          {registering ? "Already have an account? " : "New to Bechedaw? "}
          <Link className="font-bold text-emerald-800 underline hover:text-emerald-900" href={registering ? "/login" : "/register"}>
            {registering ? "Sign in" : "Create account"}
          </Link>
        </p>
      </section>
    </main>
  );
}
