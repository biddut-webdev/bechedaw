"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getCategories, getTestimonials, type PublicCategory, type PublicTestimonial } from "@/lib/public-api";

const motionProps = {
  initial: { opacity: 0, y: 18 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.15 },
  transition: { duration: 0.45, ease: "easeOut" as const },
};

export function PopularCategories() {
  const [categories, setCategories] = useState<PublicCategory[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    getCategories().then(({ categories: result }) => { if (active) setCategories(result); })
      .catch(() => { if (active) { setCategories([]); setError(true); } });
    return () => { active = false; };
  }, []);

  return (
    <section id="categories" className="scroll-mt-20 bg-white py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <motion.div {...motionProps} className="mx-auto max-w-2xl text-center"><p className="text-xs font-extrabold uppercase tracking-[0.2em] text-emerald-800">Browse by what you love</p><h2 className="mt-3 text-3xl font-extrabold tracking-tight text-stone-900 sm:text-4xl">A little something for every corner</h2><p className="mt-3 text-stone-600">Explore active categories and see what’s finding a second life.</p></motion.div>
        {categories === null ? (
          <div role="status" aria-label="Loading categories" className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-36 animate-pulse rounded-2xl bg-stone-100" />)}</div>
        ) : categories.length ? (
          <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">{categories.map((category, index) => <motion.div {...motionProps} key={category.id} transition={{ ...motionProps.transition, delay: index * 0.04 }}><Link href={`/categories/${category.id}`} className="group flex h-full min-h-36 flex-col justify-between rounded-2xl border border-stone-200 bg-[#fbfaf7] p-4 transition duration-200 hover:-translate-y-1 hover:border-emerald-300 hover:bg-emerald-50"><span className="grid h-11 w-11 place-items-center rounded-xl bg-white text-lg font-black text-emerald-800 shadow-sm">{category.name.trim().charAt(0).toUpperCase()}</span><span className="mt-5 block font-bold text-stone-800 group-hover:text-emerald-900">{category.name}<span aria-hidden="true" className="ml-2 text-emerald-800">↗</span></span></Link></motion.div>)}</div>
        ) : (
          <p className="mt-10 rounded-2xl border border-dashed border-stone-300 px-5 py-10 text-center text-sm text-stone-600">{error ? "Categories are temporarily unavailable. Please try again soon." : "Categories will appear here as the marketplace grows."}</p>
        )}
      </div>
    </section>
  );
}

export function Testimonials() {
  const [testimonials, setTestimonials] = useState<PublicTestimonial[] | null>(null);
  useEffect(() => {
    let active = true;
    getTestimonials().then(({ testimonials: result }) => { if (active) setTestimonials(result); })
      .catch(() => { if (active) setTestimonials([]); });
    return () => { active = false; };
  }, []);

  if (!testimonials?.length) return null;
  return (
    <section className="bg-[#f5f3ed] py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-8"><motion.div {...motionProps} className="mb-9"><p className="text-xs font-extrabold uppercase tracking-[0.2em] text-emerald-800">Kind words from our community</p><h2 className="mt-3 text-3xl font-extrabold text-stone-900">Real stories, shared here</h2></motion.div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{testimonials.map((item) => <motion.figure {...motionProps} key={item.id} className="rounded-2xl border border-stone-200 bg-white p-6"><div aria-label={`${item.rating} out of 5 stars`} className="tracking-widest text-amber-600">{"★".repeat(Math.max(0, Math.min(5, item.rating)))}</div><blockquote className="mt-4 leading-7 text-stone-700">“{item.comment}”</blockquote><figcaption className="mt-5 text-sm font-bold text-stone-900">{item.reviewerName}</figcaption></motion.figure>)}</div>
      </div>
    </section>
  );
}

export function HowItWorks() {
  const steps = [
    {
      number: "01",
      title: "Create your account",
      description: "Join as a Buyer or Seller and make this marketplace yours.",
      icon: <><circle key="person" cx="12" cy="8" r="3.25" /><path key="body" d="M5.5 20c.6-3.5 3-5.5 6.5-5.5s5.9 2 6.5 5.5" /><path key="add" d="M19 7v5M16.5 9.5h5" /></>,
    },
    {
      number: "02",
      title: "List or discover",
      description: "Share a well-loved item or browse for something you need.",
      icon: <><path key="folder" d="M4 7.5V5.5A1.5 1.5 0 0 1 5.5 4h3l2 2H18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.5Z" /><path key="details" d="M8.5 13.5h7M8.5 17h4.5" /></>,
    },
    {
      number: "03",
      title: "Complete a secure transaction",
      description: "Connect with confidence and keep the important details clear.",
      icon: <><path key="shield" d="M12 3.5 19 6v5.5c0 4.2-2.8 7.2-7 9-4.2-1.8-7-4.8-7-9V6l7-2.5Z" /><path key="check" d="m9 12 2 2 4-4" /></>,
    },
    {
      number: "04",
      title: "Enjoy and review",
      description: "Receive your find and help the community with a thoughtful review.",
      icon: <><path key="star" d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8L12 4Z" /></>,
    },
  ];
  return (
    <section className="bg-white py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <motion.div {...motionProps} className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-emerald-800">Simple by design</p>
          <h2 className="mt-3 text-3xl font-extrabold text-stone-900 sm:text-4xl">Good things happen in four steps</h2>
        </motion.div>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, index) => (
            <motion.article
              {...motionProps}
              transition={{ ...motionProps.transition, delay: index * 0.07 }}
              key={step.number}
              className="rounded-2xl border border-stone-200 bg-[#fbfaf7] p-6 transition hover:-translate-y-1 hover:shadow-lg"
            >
              <div className="h-full">
                <div className="flex items-center justify-between gap-3">
                  <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-100 text-sm font-extrabold text-emerald-900">{step.number}</span>
                  <span aria-hidden="true" className="grid h-12 w-12 place-items-center rounded-2xl bg-white text-emerald-800 shadow-sm ring-1 ring-emerald-100">
                    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{step.icon}</svg>
                  </span>
                </div>
                <h3 className="mt-5 text-lg font-bold text-stone-900">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-stone-600">{step.description}</p>
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function WhyChooseUs() {
  const benefits = [
    ["✓", "Verified Sellers", "Seller access is reviewed before seller-only tools are available."],
    ["⌕", "Moderated Listings", "Public listings are reviewed to help keep browsing thoughtful."],
    ["↗", "Secure Payments", "A clear, secure checkout is part of the marketplace journey."],
    ["♡", "Community Reviews", "Real feedback helps people make informed choices."],
    ["✦", "AI Shopping Assistant", "A smarter way to get help finding your next useful thing."],
  ];
  return (
    <section className="bg-[#f5f3ed] py-20 sm:py-24"><div className="mx-auto max-w-7xl px-5 sm:px-8"><div className="flex flex-wrap items-end justify-between gap-6"><motion.div {...motionProps} className="max-w-2xl"><p className="text-xs font-extrabold uppercase tracking-[0.2em] text-emerald-800">More than a marketplace</p><h2 className="mt-3 text-3xl font-extrabold text-stone-900 sm:text-4xl">A thoughtful way to shop and share</h2></motion.div><Link href="/assistant" className="inline-flex rounded-full bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-900">Try Bechedaw Assistant <span aria-hidden="true" className="ml-2">→</span></Link></div><div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">{benefits.map(([icon, title, description], index) => <motion.article {...motionProps} transition={{ ...motionProps.transition, delay: index * 0.04 }} key={title} className="rounded-2xl bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-md"><div className="h-full"><span aria-hidden="true" className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-100 text-lg font-black text-emerald-900">{icon}</span><h3 className="mt-5 font-bold text-stone-900">{title}</h3><p className="mt-2 text-sm leading-6 text-stone-600">{description}</p></div></motion.article>)}</div></div></section>
  );
}

export function SellerCallout() {
  return <section className="px-5 py-20 sm:px-8 sm:py-24"><motion.div {...motionProps} className="relative mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-emerald-900 px-7 py-12 text-white sm:px-12 sm:py-16"><div aria-hidden="true" className="absolute -right-10 -top-24 h-72 w-72 rounded-full border-[40px] border-white/5"/><p className="relative text-xs font-extrabold uppercase tracking-[0.2em] text-[#f4c97a]">Make room for something new</p><h2 className="relative mt-3 max-w-2xl text-3xl font-extrabold tracking-tight sm:text-4xl">Your next buyer might be looking for exactly what you have.</h2><p className="relative mt-4 max-w-xl leading-7 text-emerald-50/80">Join the community and give your pre-loved pieces a fresh start.</p><Link href="/become-seller" className="relative mt-7 inline-flex rounded-full bg-[#f4c97a] px-6 py-3 text-sm font-extrabold text-emerald-950 transition hover:-translate-y-0.5 hover:bg-[#ffda91]">Start Selling <span aria-hidden="true" className="ml-2">→</span></Link></motion.div></section>;
}
