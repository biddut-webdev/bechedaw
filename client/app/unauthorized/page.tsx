import Link from "next/link";

export default function UnauthorizedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#fffdf9] px-5 py-12">
      <section className="w-full max-w-xl rounded-3xl border border-stone-200 bg-white p-8 text-center shadow-sm sm:p-12">
        <span aria-hidden="true" className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-amber-100 text-2xl font-black text-amber-900">!</span>
        <p className="mt-5 text-sm font-extrabold uppercase tracking-[0.2em] text-emerald-800">Access denied</p>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-stone-950">You do not have permission to view this page.</h1>
        <p className="mx-auto mt-3 max-w-md leading-7 text-stone-600">Your account does not have access to this area. If you believe this is a mistake, sign in with the right account or head back to the marketplace.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href="/" className="rounded-full bg-emerald-800 px-6 py-3 text-sm font-bold text-white transition hover:bg-emerald-900">Back to home</Link>
          <Link href="/login" className="rounded-full border border-stone-300 bg-white px-6 py-3 text-sm font-bold text-stone-800 transition hover:border-emerald-700 hover:text-emerald-900">Sign in</Link>
        </div>
      </section>
    </main>
  );
}
