import Link from "next/link";
import { FeaturedListings } from "@/components/listings/featured-listings";
import { HowItWorks, PopularCategories, SellerCallout, Testimonials, WhyChooseUs } from "@/components/home/public-sections";

export default function HomePage() {
  return (
    <main>
      <section className="relative isolate overflow-hidden bg-[#e9e7da]">
        <div aria-hidden="true" className="absolute inset-0 -z-20 bg-cover bg-center" style={{ backgroundImage: "linear-gradient(90deg, rgba(20,42,33,.86) 0%, rgba(20,42,33,.68) 48%, rgba(20,42,33,.16) 100%), url('https://images.unsplash.com/photo-1538688525198-9b88f6f53126?auto=format&fit=crop&w=2200&q=85')" }} />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-emerald-950/35 via-transparent to-transparent" />
        <div className="mx-auto flex min-h-[590px] max-w-7xl items-center px-5 py-20 sm:min-h-[660px] sm:px-8 lg:py-28">
          <div className="max-w-2xl text-white">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-4 py-2 text-xs font-bold uppercase tracking-[0.16em] text-white backdrop-blur-sm"><span className="h-2 w-2 rounded-full bg-[#f4c97a]" />Find good things. Pass them on.</p>
            <h1 className="mt-6 text-5xl font-black leading-[1.05] tracking-[-0.045em] sm:text-6xl lg:text-7xl">A fresh start for <span className="text-[#f4c97a]">pre-loved</span> things.</h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-white/85 sm:text-lg sm:leading-8">Discover useful, loved-before finds from your community — or give something you own a new story with someone else.</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/become-seller" className="inline-flex items-center justify-center rounded-full bg-[#f4c97a] px-7 py-3.5 text-sm font-extrabold text-emerald-950 shadow-lg transition hover:-translate-y-0.5 hover:bg-[#ffda91]">Start Selling <span aria-hidden="true" className="ml-2">→</span></Link>
              <Link href="/browse" className="inline-flex items-center justify-center rounded-full border border-white/70 bg-white/10 px-7 py-3.5 text-sm font-extrabold text-white backdrop-blur-sm transition hover:bg-white hover:text-emerald-950">Explore Listings</Link>
            </div>
            <div className="mt-10 flex items-center gap-3 text-sm text-white/75"><span className="flex -space-x-2"><span className="h-8 w-8 rounded-full border-2 border-white/60 bg-amber-200"/><span className="h-8 w-8 rounded-full border-2 border-white/60 bg-emerald-300"/><span className="h-8 w-8 rounded-full border-2 border-white/60 bg-sky-200"/></span><span>A more thoughtful way to find what you need.</span></div>
          </div>
        </div>
        <div className="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-[#f5f3ed] to-transparent" />
      </section>

      <FeaturedListings />
      <HowItWorks />
      <PopularCategories />
      <WhyChooseUs />
      <Testimonials />
      <SellerCallout />
    </main>
  );
}
