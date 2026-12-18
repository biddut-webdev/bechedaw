import Link from "next/link";

export default function NotFound() {
  return <main className="flex min-h-screen flex-col items-center justify-center bg-[#fffdf9] px-5 text-center"><p className="text-sm font-extrabold uppercase tracking-[0.2em] text-emerald-800">404 · Not found</p><h1 className="mt-3 text-4xl font-black text-stone-900">This page wandered off.</h1><p className="mt-3 max-w-md leading-7 text-stone-600">The page may have moved, or the link may be out of date. Let’s find you something good.</p><Link href="/" className="mt-6 rounded-full bg-emerald-800 px-6 py-3 font-bold text-white hover:bg-emerald-900">Back to home</Link></main>;
}
