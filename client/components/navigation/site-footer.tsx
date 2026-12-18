"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { toast } from "@/lib/toast";

const quickLinks = [
  ["Home", "/"],
  ["Browse listings", "/browse"],
  ["Categories", "/categories"],
  ["About us", "/about"],
  ["Contact", "/contact"],
  ["Terms", "/terms"],
];

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SiteFooter() {
  const [submitted, setSubmitted] = useState(false);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");

  function subscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = email.trim();
    const validation = !trimmed
      ? "Enter your email address."
      : trimmed.length > 254 || !emailPattern.test(trimmed)
        ? "Enter a valid email address."
        : "";
    if (validation) {
      setSubmitted(false);
      setError(validation);
      toast.error(validation);
      return;
    }
    setError("");
    setSubmitted(true);
  }

  return (
    <footer className="mt-24 bg-[#173c31] text-white">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-14 sm:px-8 lg:grid-cols-[1.2fr_0.8fr_1.2fr] lg:py-16">
        <section>
          <Link href="/" className="inline-flex items-center gap-2.5 text-lg font-extrabold tracking-tight">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#f4c97a] text-lg font-black text-[#173c31]">b.</span>
            Bechedaw.com
          </Link>
          <p className="mt-4 max-w-sm text-sm leading-7 text-emerald-50/75">A better way to give pre-loved finds a new home. Discover thoughtfully shared goods from your community.</p>
          <a href="mailto:hello@bechedaw.com" className="mt-4 inline-block text-sm font-semibold text-[#f4c97a] hover:underline">hello@bechedaw.com</a>
          <div className="mt-5 flex gap-3">
            <a href="https://x.com" target="_blank" rel="noreferrer" aria-label="Bechedaw on X" className="grid h-10 w-10 place-items-center rounded-full border border-white/20 transition hover:bg-white/10">
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-current"><path d="M18.9 2H22l-6.78 7.75L23.2 22h-6.25l-4.9-7.4L5.58 22H2.45l7.25-8.29L1.8 2h6.4l4.43 6.76L18.9 2Zm-1.1 18h1.73L7.27 3.89H5.41L17.8 20Z" /></svg>
            </a>
            <a href="https://instagram.com" target="_blank" rel="noreferrer" aria-label="Bechedaw on Instagram" className="grid h-10 w-10 place-items-center rounded-full border border-white/20 text-sm font-bold transition hover:bg-white/10">ig</a>
          </div>
        </section>

        <section>
          <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-[#f4c97a]">Explore</h2>
          <ul className="mt-5 grid gap-3">
            {quickLinks.map(([label, href]) => <li key={href}><Link href={href} className="text-sm text-emerald-50/80 transition hover:text-white">{label}</Link></li>)}
          </ul>
        </section>

        <section>
          <h2 className="text-xl font-bold">A little good in your inbox</h2>
          <p className="mt-2 text-sm leading-6 text-emerald-50/75">Get occasional marketplace highlights and second-life inspiration.</p>
          <form onSubmit={subscribe} noValidate className="mt-5 flex rounded-xl bg-white p-1.5 focus-within:ring-2 focus-within:ring-[#f4c97a]">
            <label htmlFor="newsletter-email" className="sr-only">Email address</label>
            <input
              id="newsletter-email"
              type="email"
              value={email}
              maxLength={254}
              onChange={(event) => { setEmail(event.target.value); setError(""); }}
              aria-invalid={Boolean(error)}
              aria-describedby="newsletter-status"
              placeholder="Your email address"
              className="min-w-0 flex-1 rounded-lg px-3 py-2 text-sm text-stone-900 outline-none placeholder:text-stone-400"
            />
            <button className="shrink-0 rounded-lg bg-[#f4c97a] px-4 py-2 text-sm font-bold text-[#173c31] transition hover:bg-[#ffda91]">Join</button>
          </form>
          <p id="newsletter-status" role={error ? "alert" : "status"} className={`mt-2 min-h-5 text-xs ${error ? "font-semibold text-[#ffd4d4]" : "text-emerald-50/70"}`}>
            {error || (submitted ? "Thanks for your interest — newsletter signups aren't enabled yet." : "Newsletter signup preview — no email is stored.")}
          </p>
        </section>
      </div>
      <div className="border-t border-white/15">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-5 py-5 text-xs text-emerald-50/60 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>© {new Date().getFullYear()} Bechedaw.com. All rights reserved.</p>
          <p>Good finds deserve another chapter.</p>
        </div>
      </div>
    </footer>
  );
}
