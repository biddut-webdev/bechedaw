import type { Metadata } from "next";

export const metadata: Metadata = { title: "Contact | Bechedaw.com" };

export default function ContactPage() {
  return <main className="min-h-[55vh] bg-[#f5f3ed] px-5 py-16 sm:px-8 sm:py-24"><div className="mx-auto max-w-4xl rounded-[2rem] bg-white p-8 shadow-sm sm:p-12"><p className="text-xs font-extrabold uppercase tracking-[0.2em] text-emerald-800">We’d love to hear from you</p><h1 className="mt-3 text-4xl font-extrabold tracking-tight text-stone-900">Contact us</h1><p className="mt-5 max-w-2xl leading-7 text-stone-600">Questions about finding or sharing something on Bechedaw.com? Send our team a note and we’ll be glad to hear from you.</p><a href="mailto:hello@bechedaw.com" className="mt-7 inline-flex rounded-full bg-emerald-800 px-6 py-3 font-bold text-white transition hover:bg-emerald-900">hello@bechedaw.com</a><p className="mt-5 text-sm text-stone-500">Contact form submissions are not enabled on this page.</p></div></main>;
}
