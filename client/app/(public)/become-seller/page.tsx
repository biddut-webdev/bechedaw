import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Become a Seller | Bechedaw.com" };

export default function BecomeSellerPage() {
  return (
    <main className="min-h-[55vh] bg-[#eaf1e8] px-5 py-16 sm:px-8 sm:py-24">
      <section className="mx-auto max-w-4xl rounded-[2rem] bg-white p-8 shadow-sm sm:p-12">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-emerald-800">Share something good</p>
        <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-stone-900 sm:text-5xl">Give your pre-loved finds a new home.</h1>
        <p className="mt-5 max-w-2xl text-lg leading-8 text-stone-600">Join Bechedaw.com as a seller. Every seller application is reviewed before seller-only marketplace tools become available.</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link href="/dashboard/user/become-seller" className="inline-flex justify-center rounded-full bg-emerald-800 px-6 py-3 font-bold text-white hover:bg-emerald-900">Apply to become a seller</Link>
          <Link href="/register" className="inline-flex justify-center rounded-full border border-stone-300 px-6 py-3 font-bold text-stone-800 hover:bg-stone-50">Create an account</Link>
          <Link href="/login" className="inline-flex justify-center rounded-full border border-stone-300 px-6 py-3 font-bold text-stone-800 hover:bg-stone-50">Log in</Link>
        </div>
        <p className="mt-6 text-sm leading-6 text-stone-500">Already have an account? Sign in and open the seller application to submit your business name, description, and NID or business document for review. New accounts can choose the seller role during registration.</p>
      </section>
    </main>
  );
}
