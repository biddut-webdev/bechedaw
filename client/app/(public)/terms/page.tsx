import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms | Bechedaw.com" };

export default function TermsPage() {
  return <main className="min-h-[55vh] bg-[#f5f3ed] px-5 py-16 sm:px-8 sm:py-24"><article className="mx-auto max-w-3xl rounded-3xl bg-white p-8 sm:p-12"><p className="text-xs font-extrabold uppercase tracking-[0.2em] text-emerald-800">Bechedaw.com</p><h1 className="mt-3 text-4xl font-extrabold text-stone-900">Terms of Use</h1><p className="mt-6 leading-7 text-stone-600">Bechedaw.com is a marketplace for discovering pre-loved goods shared by its community. By using the site, you agree to provide accurate account information, treat other members respectfully, and use the service lawfully.</p><h2 className="mt-8 text-xl font-bold text-stone-900">Listings and community</h2><p className="mt-3 leading-7 text-stone-600">Public listing information is provided by sellers and displayed for discovery. Listing visibility is subject to marketplace review. Always confirm item details with the seller before making a decision.</p><h2 className="mt-8 text-xl font-bold text-stone-900">Questions</h2><p className="mt-3 leading-7 text-stone-600">For questions about these terms, contact <a className="font-semibold text-emerald-800 underline" href="mailto:hello@bechedaw.com">hello@bechedaw.com</a>.</p></article></main>;
}
