"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { Spinner } from "@/components/feedback/spinner";
import { OrderReviewSection } from "@/components/reviews/review-panels";
import { protectedApi, protectedFile } from "@/lib/protected-api";
import { getListing } from "@/lib/public-api";
import { toast } from "@/lib/toast";

type Payment = { id: string; transactionId: string; amount: number; method: string; status: string; createdAt: string };
type Order = {
  id: string; buyerId: string; sellerId: string; listingId: string; amount: number; status: string; paymentStatus: string;
  shippingAddress: Record<string, string>; createdAt: string; updatedAt: string;
  listing: { id: string; title: string; description: string; images: string[]; price: number; condition: string; location: string } | null;
  buyer: { id: string; name: string; email: string } | null;
  seller: { id: string; name: string; email: string; businessName?: string } | null;
  payments: Payment[];
  review?: { id: string; rating: number; comment: string; createdAt: string } | null;
  refundRequests?: Array<{ id: string; status: string; requestedAt: string; reviewedAt?: string }>;
};

const money = (value: number) => `${value.toFixed(2)} BDT`;
const inputClass = "mt-1.5 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-normal text-stone-900 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100 disabled:opacity-60";
const primaryButton = "inline-flex items-center justify-center rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:cursor-wait disabled:opacity-60";
const secondaryButton = "inline-flex items-center justify-center rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-bold text-stone-800 transition hover:bg-stone-50 disabled:opacity-50";

const statusTone: Record<string, string> = {
  paid: "bg-emerald-50 text-emerald-800",
  delivered: "bg-emerald-50 text-emerald-800",
  confirmed: "bg-amber-50 text-amber-800",
  pending: "bg-amber-50 text-amber-800",
  shipped: "bg-sky-50 text-sky-800",
  failed: "bg-red-50 text-red-700",
  cancelled: "bg-red-50 text-red-700",
  refunded: "bg-red-50 text-red-700",
  unpaid: "bg-stone-100 text-stone-700",
};

type CheckoutValues = { name: string; phone: string; address: string; city: string; postalCode: string; country: string };
const shippingFields: Array<[keyof CheckoutValues, string]> = [
  ["name", "Recipient name"],
  ["phone", "Phone"],
  ["address", "Street address"],
  ["city", "City"],
  ["postalCode", "Postal code"],
  ["country", "Country"],
];

const MAX_VERIFICATION_POLLS = 10;
const VERIFICATION_POLL_MS = 3000;

function isValidStripeCheckoutUrl(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    return url.protocol === "https:" && url.hostname === "checkout.stripe.com";
  } catch {
    return false;
  }
}

export function Checkout({ listingId }: { listingId: string }) {
  const [listing, setListing] = useState<Order["listing"]>(null);
  const [listingLoading, setListingLoading] = useState(true);
  const [values, setValues] = useState<CheckoutValues>({ name: "", phone: "", address: "", city: "", postalCode: "", country: "Bangladesh" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [createdOrderId, setCreatedOrderId] = useState("");
  const submittingRef = useRef(false);

  useEffect(() => {
    let active = true;
    getListing(listingId)
      .then((data) => { if (active) { setListing(data.listing); setListingLoading(false); } })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : "Could not load this listing.";
        setError(message);
        setListingLoading(false);
        toast.error(message);
      });
    return () => { active = false; };
  }, [listingId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current || createdOrderId) return;
    setError("");
    const missing = shippingFields.find(([key]) => !values[key].trim());
    if (missing) {
      const message = `${missing[1]} is required.`;
      setError(message);
      toast.error(message);
      return;
    }

    const shippingAddress: CheckoutValues = {
      name: values.name.trim(),
      phone: values.phone.trim(),
      address: values.address.trim(),
      city: values.city.trim(),
      postalCode: values.postalCode.trim(),
      country: values.country.trim(),
    };

    submittingRef.current = true;
    setBusy(true);
    let createdId = "";
    try {
      const created = await protectedApi<{ order: Order }>("/api/orders", {
        method: "POST",
        body: JSON.stringify({ listingId, shippingAddress }),
      });
      createdId = created.order.id;
      setCreatedOrderId(createdId);
      const payment = await protectedApi<{ paymentUrl: string }>(`/api/payments/orders/${encodeURIComponent(createdId)}`, { method: "POST" });
      if (!isValidStripeCheckoutUrl(payment.paymentUrl)) {
        throw new Error("The payment gateway did not return a valid Stripe Checkout URL.");
      }
      window.location.assign(payment.paymentUrl);
    } catch (cause) {
      const base = cause instanceof Error ? cause.message : "Checkout could not be started.";
      const message = createdId ? `Your order was created, but payment could not be started: ${base}` : base;
      setError(message);
      toast.error(message);
      setBusy(false);
      submittingRef.current = false;
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <Link href={`/listings/${listingId}`} className="text-sm font-bold text-emerald-800 hover:underline">← Back to listing</Link>
      <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-stone-950">Checkout</h1>
      <p className="mt-2 text-stone-600">Confirm the delivery address before continuing to Stripe Checkout. The amount is always taken from the listing price.</p>
      {error && <Alert>{error}</Alert>}

      {listingLoading && (
        <div role="status" className="mt-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <Spinner label="Loading listing details…" />
        </div>
      )}
      {listing && (
        <section className="mt-6 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-stone-500">Order summary</p>
          <h2 className="mt-1 font-bold text-stone-900">{listing.title}</h2>
          <p className="mt-2 text-lg font-extrabold text-emerald-900">{money(listing.price)}</p>
        </section>
      )}

      {createdOrderId ? (
        <section className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <p className="font-semibold text-amber-950">Your order has been created.</p>
          <Link href={`/dashboard/user/orders/${createdOrderId}`} className={`mt-3 ${primaryButton}`}>Continue to order and payment</Link>
        </section>
      ) : (
        <form onSubmit={submit} noValidate className="mt-6 grid gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:grid-cols-2 sm:p-6">
          <Input label="Recipient name" value={values.name} onChange={(name) => setValues({ ...values, name })} disabled={busy} />
          <Input label="Phone" value={values.phone} onChange={(phone) => setValues({ ...values, phone })} disabled={busy} />
          <Input label="Street address" value={values.address} onChange={(address) => setValues({ ...values, address })} disabled={busy} />
          <Input label="City" value={values.city} onChange={(city) => setValues({ ...values, city })} disabled={busy} />
          <Input label="Postal code" value={values.postalCode} onChange={(postalCode) => setValues({ ...values, postalCode })} disabled={busy} />
          <Input label="Country" value={values.country} onChange={(country) => setValues({ ...values, country })} disabled={busy} />
          <div className="sm:col-span-2">
            <button disabled={busy || !listing} className={`w-full sm:w-auto ${primaryButton}`}>
              {busy ? <Spinner label="Starting secure checkout…" className="text-sm font-bold text-white" /> : "Confirm address and pay"}
            </button>
            <p className="mt-2 text-xs text-stone-500">You will be redirected to Stripe Checkout (Test Mode) to complete payment securely. Orders are only marked paid after backend verification.</p>
          </div>
        </form>
      )}
    </main>
  );
}

export function BuyerOrders({ basePath = "/dashboard/user/orders" }: { basePath?: string }) {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    protectedApi<{ orders: Order[] }>("/api/orders")
      .then((data) => { if (active) { setOrders(data.orders); setError(""); } })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : "Could not load orders.";
        setError(message);
        toast.error(message);
      });
    return () => { active = false; };
  }, [attempt]);

  return (
    <main className="mx-auto max-w-5xl px-4 py-7 sm:px-6 lg:px-8">
      <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-800">Purchases</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-stone-950 sm:text-4xl">My orders</h1>
      <p className="mt-2 text-stone-600">Track order status and payment progress for everything you have bought.</p>
      {error && (
        <div className="mt-5">
          <Alert>
            {error}{" "}
            <button type="button" onClick={() => { setOrders(null); setAttempt((value) => value + 1); }} className="font-bold underline">Try again</button>
          </Alert>
        </div>
      )}
      {!orders && !error && <div role="status" className="mt-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"><Spinner label="Loading orders…" /></div>}
      {orders?.length === 0 && (
        <div className="mt-6 rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
          <h2 className="text-xl font-bold text-stone-900">No orders yet</h2>
          <p className="mt-2 text-sm text-stone-600">When you buy an item, it will appear here with its payment and delivery status.</p>
          <Link href="/browse" className={`mt-5 ${primaryButton}`}>Browse listings</Link>
        </div>
      )}
      {!!orders?.length && (
        <div className="mt-6 grid gap-3">
          {orders.map((order) => (
            <Link key={order.id} href={`${basePath}/${order.id}`} className="block rounded-2xl border border-stone-200 bg-white p-5 shadow-sm transition hover:border-emerald-400 hover:shadow-md">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-bold text-stone-900">{order.listing?.title ?? "Listing removed"}</h2>
                  <p className="mt-1 break-all text-xs text-stone-500">Order {order.id}</p>
                </div>
                <strong className="shrink-0 text-stone-950">{money(order.amount)}</strong>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-bold">
                <span className={`rounded-full px-2.5 py-1 capitalize ${statusTone[order.paymentStatus] ?? "bg-stone-100 text-stone-700"}`}>Payment: {order.paymentStatus}</span>
                <span className={`rounded-full px-2.5 py-1 capitalize ${statusTone[order.status] ?? "bg-stone-100 text-stone-700"}`}>Order: {order.status}</span>
                <span className="ml-auto font-semibold text-emerald-800">View details →</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}

type PaymentNotice = { key: string; tone: "success" | "error" | "info"; message: string };

function paymentFeedback(payment: string, order: Order | null, hasPendingPayment: boolean, isPolling: boolean): PaymentNotice | null {
  if (!payment || !order) return null;

  if (order.paymentStatus === "paid") {
    return {
      key: "verified-paid",
      tone: "success",
      message: "Payment verified by the server. Your order is confirmed and your receipt is available below.",
    };
  }
  if (order.paymentStatus === "refunded") {
    return {
      key: "refunded",
      tone: "info",
      message: "This order's payment is marked refunded by the server.",
    };
  }
  if (payment === "cancel") {
    return hasPendingPayment
      ? {
          key: "cancel-pending",
          tone: "info",
          message: "Payment was cancelled on Stripe Checkout. No charge was confirmed. Your previous checkout attempt is still pending until Stripe expires the session, so another checkout cannot be started yet.",
        }
      : {
          key: "cancel",
          tone: "info",
          message: "Payment was cancelled. No charge was confirmed. You can retry payment from this order.",
        };
  }
  if (payment === "verification-failed") {
    return {
      key: "verification-failed",
      tone: "error",
      message: "Payment verification failed. No paid status was recorded.",
    };
  }
  if (payment === "fail") {
    return {
      key: "fail",
      tone: "error",
      message: hasPendingPayment
        ? "Payment failed. A payment attempt is still awaiting confirmation before retrying."
        : "Payment failed. No paid status was recorded. You can retry payment from this order.",
    };
  }
  if (order.paymentStatus === "failed") {
    return {
      key: "backend-failed",
      tone: "error",
      message: "Payment failed according to the server. No paid status was recorded. You can retry payment from this order.",
    };
  }
  if (payment === "verification-pending" || payment === "success") {
    return {
      key: isPolling ? "awaiting-verification-polling" : "awaiting-verification-idle",
      tone: "info",
      message: isPolling
        ? "Your payment is awaiting backend verification from Stripe. We never mark an order paid from the return URL alone. Checking status automatically…"
        : "Your payment is still awaiting backend verification from Stripe. We never mark an order paid from the return URL alone. Refresh status to check again.",
    };
  }
  return {
    key: "unknown",
    tone: "info",
    message: "Payment result could not be determined. Check the verified order status below.",
  };
}

export function OrderDetail({ orderId, basePath = "/dashboard/user/orders", payment = "" }: { orderId: string; basePath?: string; payment?: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [cancellingPending, setCancellingPending] = useState(false);
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const [requestingRefund, setRequestingRefund] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"" | "cancel-pending" | "cancel-order" | "refund">("");
  const [pollCount, setPollCount] = useState(0);
  const [busyAction, setBusyAction] = useState<"" | "pay" | "delivered" | "shipped">("");
  const [downloadingId, setDownloadingId] = useState("");
  const notifiedPaymentKey = useRef("");
  const payingRef = useRef(false);
  const autoCancelledRef = useRef(false);
  const lastPaymentStatusRef = useRef("");

  const pendingPayment = order && order.paymentStatus !== "paid"
    ? order.payments.find((item) => item.status === "pending")
    : undefined;
  const shouldPollPayment = Boolean(
    order
    && order.status === "pending"
    && order.paymentStatus === "unpaid"
    && payment !== "cancel"
    && (payment === "verification-pending" || payment === "success" || Boolean(pendingPayment))
    && pollCount < MAX_VERIFICATION_POLLS,
  );
  const paymentNotice = paymentFeedback(payment, order, Boolean(pendingPayment), shouldPollPayment);

  useEffect(() => {
    let active = true;
    protectedApi<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}`)
      .then((data) => {
        if (!active) return;
        lastPaymentStatusRef.current = data.order.paymentStatus;
        setOrder(data.order);
        setError("");
      })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : "Could not load this order.";
        setError(message);
        toast.error(message);
      });
    return () => { active = false; };
  }, [orderId, refresh]);

  useEffect(() => {
    if (payment !== "cancel" || !pendingPayment || autoCancelledRef.current) return;
    autoCancelledRef.current = true;
    let active = true;
    const cancelOnReturn = async () => {
      await Promise.resolve();
      if (!active) return;
      setCancellingPending(true);
      try {
        const result = await protectedApi<{ cancelled?: boolean; verified?: boolean }>(`/api/payments/orders/${encodeURIComponent(orderId)}/cancel`, { method: "POST" });
        const fresh = await protectedApi<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}`);
        if (!active) return;
        lastPaymentStatusRef.current = fresh.order.paymentStatus;
        setOrder(fresh.order);
        if (result.verified || fresh.order.paymentStatus === "paid") {
          notifiedPaymentKey.current = "verified-paid";
          const message = "Payment verified! Your order is confirmed.";
          setNotice(message);
          toast.success(message);
        } else if (result.cancelled) {
          notifiedPaymentKey.current = "cancel";
          toast.info("Cancelled checkout attempt cleared. You can retry payment now.");
        }
      } catch (cause: unknown) {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : "Could not cancel the pending checkout session.";
        setError(message);
        toast.error(message);
      } finally {
        if (active) setCancellingPending(false);
      }
    };
    void cancelOnReturn();
    return () => { active = false; };
  }, [orderId, payment, pendingPayment]);

  useEffect(() => {
    if (!shouldPollPayment) return;
    let active = true;
    const timer = window.setTimeout(() => {
      protectedApi(`/api/payments/orders/${encodeURIComponent(orderId)}/reconcile`, { method: "POST" })
        .catch(() => undefined)
        .then(() => protectedApi<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}`))
        .then((data) => {
          if (!active) return;
          const previousStatus = lastPaymentStatusRef.current;
          lastPaymentStatusRef.current = data.order.paymentStatus;
          setOrder(data.order);
          if (previousStatus !== "paid" && data.order.paymentStatus === "paid") {
            notifiedPaymentKey.current = "verified-paid";
            toast.success("Payment verified! Your order is confirmed.");
          } else if (previousStatus !== "failed" && data.order.paymentStatus === "failed") {
            notifiedPaymentKey.current = payment === "fail" ? "fail" : "backend-failed";
            toast.error("Payment failed. No paid status was recorded.");
          }
          setPollCount((count) => count + 1);
        })
        .catch(() => {
          if (active) setPollCount((count) => count + 1);
        });
    }, VERIFICATION_POLL_MS);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [orderId, payment, pollCount, shouldPollPayment]);

  useEffect(() => {
    if (!paymentNotice || notifiedPaymentKey.current === paymentNotice.key) return;
    // Do not toast twice when transitioning from polling to idle pending text.
    if (paymentNotice.key === "awaiting-verification-idle" && notifiedPaymentKey.current === "awaiting-verification-polling") {
      notifiedPaymentKey.current = paymentNotice.key;
      return;
    }
    notifiedPaymentKey.current = paymentNotice.key;
    if (paymentNotice.tone === "success") toast.success(paymentNotice.message);
    else if (paymentNotice.tone === "error") toast.error(paymentNotice.message);
    else toast.info(paymentNotice.message);
  }, [paymentNotice]);

  async function refreshStatus() {
    if (checkingStatus) return;
    setCheckingStatus(true);
    setError("");
    setNotice("");
    try {
      let reconcileError = "";
      if (order && order.paymentStatus !== "paid") {
        try {
          await protectedApi(`/api/payments/orders/${encodeURIComponent(orderId)}/reconcile`, { method: "POST" });
        } catch (cause) {
          reconcileError = cause instanceof Error ? cause.message : "";
        }
      }
      const data = await protectedApi<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}`);
      const wasPaid = lastPaymentStatusRef.current === "paid";
      lastPaymentStatusRef.current = data.order.paymentStatus;
      setOrder(data.order);
      setPollCount(0);
      if (data.order.paymentStatus === "paid" && !wasPaid) {
        const message = "Payment verified! Your order is confirmed.";
        notifiedPaymentKey.current = "verified-paid";
        setNotice(message);
        toast.success(message);
      } else if (data.order.paymentStatus === "paid") {
        notifiedPaymentKey.current = "verified-paid";
        toast.success("Payment status is verified and paid.");
      } else if (reconcileError) {
        setError(reconcileError);
        toast.error(reconcileError);
      } else if (data.order.paymentStatus === "failed") {
        notifiedPaymentKey.current = payment === "fail" ? "fail" : "backend-failed";
        toast.error("Payment is marked failed by the server.");
      } else {
        toast.info("Status checked. Payment is still awaiting backend verification.");
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not refresh order status.";
      setError(message);
      toast.error(message);
    } finally {
      setCheckingStatus(false);
    }
  }

  async function cancelPending() {
    if (cancellingPending) return;
    setCancellingPending(true);
    setError("");
    setNotice("");
    try {
      const result = await protectedApi<{ cancelled?: boolean; verified?: boolean }>(`/api/payments/orders/${encodeURIComponent(orderId)}/cancel`, { method: "POST" });
      const data = await protectedApi<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}`);
      lastPaymentStatusRef.current = data.order.paymentStatus;
      setOrder(data.order);
      if (result.verified || data.order.paymentStatus === "paid") {
        notifiedPaymentKey.current = "verified-paid";
        const message = "Payment verified! Your order is confirmed.";
        setNotice(message);
        toast.success(message);
      } else {
        const message = "Pending checkout session cancelled. You can retry payment now.";
        setNotice(message);
        toast.info(message);
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not cancel the pending payment attempt.";
      setError(message);
      toast.error(message);
    } finally {
      setCancellingPending(false);
    }
  }

  async function cancelOrder() {
    if (cancellingOrder) return;
    setCancellingOrder(true);
    setError("");
    setNotice("");
    try {
      if (pendingPayment) {
        const paymentResult = await protectedApi<{ verified?: boolean }>(`/api/payments/orders/${encodeURIComponent(orderId)}/cancel`, { method: "POST" });
        if (paymentResult.verified) {
          const paid = await protectedApi<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}`);
          setOrder(paid.order);
          toast.info("Stripe confirmed payment; this order must use the refund request workflow.");
          return;
        }
      }
      const result = await protectedApi<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, { method: "POST" });
      setOrder(result.order);
      setNotice("Order cancelled.");
      toast.success("Order cancelled.");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "The order could not be cancelled.";
      setError(message);
      toast.error(message);
      setRefresh((value) => value + 1);
    } finally { setCancellingOrder(false); }
  }

  async function requestRefund() {
    if (requestingRefund) return;
    setRequestingRefund(true);
    setError("");
    try {
      await protectedApi(`/api/payments/orders/${encodeURIComponent(orderId)}/refunds`, { method: "POST" });
      const fresh = await protectedApi<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}`);
      setOrder(fresh.order);
      toast.success("Refund request sent to an administrator.");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Refund request could not be submitted.";
      setError(message);
      toast.error(message);
    } finally { setRequestingRefund(false); }
  }

  async function pay() {
    if (payingRef.current || pendingPayment) return;
    payingRef.current = true;
    setBusy(true);
    setBusyAction("pay");
    setError("");
    setNotice("");
    try {
      const result = await protectedApi<{ paymentUrl: string }>(`/api/payments/orders/${encodeURIComponent(orderId)}`, { method: "POST" });
      if (!isValidStripeCheckoutUrl(result.paymentUrl)) {
        throw new Error("The payment gateway did not return a valid Stripe Checkout URL.");
      }
      window.location.assign(result.paymentUrl);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Payment could not be started.";
      setError(message);
      toast.error(message);
      setBusy(false);
      setBusyAction("");
      payingRef.current = false;
      setRefresh((value) => value + 1);
    }
  }

  async function updateStatus(action: "shipped" | "delivered") {
    setBusy(true);
    setBusyAction(action);
    setError("");
    setNotice("");
    try {
      await protectedApi(`/api/orders/${encodeURIComponent(orderId)}/${action}`, { method: "PATCH" });
      const message = `Order marked ${action}.`;
      setNotice(message);
      toast.success(message);
      setRefresh((value) => value + 1);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Order status could not be updated.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
      setBusyAction("");
    }
  }

  async function download(paymentId: string) {
    setDownloadingId(paymentId);
    setError("");
    try {
      const file = await protectedFile(`/api/payments/${encodeURIComponent(paymentId)}/receipt`);
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `receipt-${orderId}.txt`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Receipt downloaded.");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Receipt could not be downloaded.";
      setError(message);
      toast.error(message);
    } finally {
      setDownloadingId("");
    }
  }

  const backLabel = basePath === "/dashboard/seller/purchases" ? "← My purchases" : "← My orders";

  if (error && !order) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <Alert>
          {error}{" "}
          <button type="button" onClick={() => { setError(""); setRefresh((value) => value + 1); }} className="font-bold underline">Try again</button>
        </Alert>
        <Link href={basePath} className={`mt-4 ${secondaryButton}`}>{backLabel}</Link>
      </main>
    );
  }
  if (!order) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div role="status" className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"><Spinner label="Loading order details…" /></div>
      </main>
    );
  }
  const paidPayment = order.payments.find((item) => item.status === "paid");

  return (
    <main className="mx-auto max-w-4xl px-4 py-7 sm:px-6 lg:px-8">
      <Link href={basePath} className="text-sm font-bold text-emerald-800 hover:underline">{backLabel}</Link>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-stone-950 sm:text-4xl">Order details</h1>
          <p className="mt-2 break-all text-sm text-stone-500">Order {order.id}</p>
        </div>
        <strong className="text-xl text-stone-950">{money(order.amount)}</strong>
      </div>

      {paymentNotice && (
        <p role={paymentNotice.tone === "error" ? "alert" : "status"} className={`mt-4 rounded-xl border p-3 text-sm font-semibold ${
          paymentNotice.tone === "success"
            ? "border-emerald-200 bg-emerald-50 text-emerald-900"
            : paymentNotice.tone === "error"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-amber-200 bg-amber-50 text-amber-900"
        }`}>
          {paymentNotice.message}
        </p>
      )}
      {notice && <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">{notice}</p>}
      {error && <Alert>{error}</Alert>}

      <div className="mt-6 grid gap-5 md:grid-cols-2">
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="font-bold text-stone-950">Listing</h2>
          <p className="mt-2 text-stone-800">{order.listing?.title ?? "Listing removed"}</p>
          {order.listing && <>
            <p className="mt-1 text-sm text-stone-600">{order.listing.description}</p>
            <p className="mt-2 text-sm text-stone-700">{order.listing.condition} · {order.listing.location}</p>
          </>}
        </section>
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="font-bold text-stone-950">Seller</h2>
          <p className="mt-2 text-stone-800">{order.seller?.businessName || order.seller?.name || "Seller unavailable"}</p>
          {order.seller && <p className="mt-1 break-all text-sm text-stone-600">{order.seller.email}</p>}
        </section>
      </div>

      <section className="mt-5 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="font-bold text-stone-950">Order and payment status</h2>
        <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
          <span className={`rounded-full px-2.5 py-1 capitalize ${statusTone[order.status] ?? "bg-stone-100 text-stone-700"}`}>Order: {order.status}</span>
          <span className={`rounded-full px-2.5 py-1 capitalize ${statusTone[order.paymentStatus] ?? "bg-stone-100 text-stone-700"}`}>Payment: {order.paymentStatus}</span>
        </div>
        <p className="mt-2 text-xs text-stone-500">Placed {new Date(order.createdAt).toLocaleString()} · Updated {new Date(order.updatedAt).toLocaleString()}</p>
        <h3 className="mt-5 text-sm font-bold text-stone-900">Payment attempts</h3>
        {order.payments.length ? (
          <ul className="mt-2 space-y-2 text-sm">
            {order.payments.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-100 px-3 py-2">
                <span className="min-w-0 break-words">{item.method} · {item.transactionId}</span>
                <span className="flex items-center gap-3">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${statusTone[item.status] ?? "bg-stone-100 text-stone-700"}`}>{item.status}</span>
                  {item.status === "paid" && (
                    <button type="button" disabled={downloadingId === item.id} onClick={() => void download(item.id)} className="font-semibold text-emerald-800 hover:underline disabled:opacity-50">
                      {downloadingId === item.id ? "Downloading…" : "Download receipt"}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-stone-500">No payment attempts yet.</p>}
        {order.status === "pending" && ["unpaid", "failed"].includes(order.paymentStatus) && (
          pendingPayment ? (
            <div role="status" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
              <p className="font-bold">Payment attempt pending verification</p>
              <p className="mt-1 break-words text-amber-900">
                Checkout attempt <span className="font-mono text-xs">{pendingPayment.transactionId}</span> is awaiting confirmation from Stripe. To prevent duplicate charges, a new payment cannot be started until this attempt is verified or cancelled.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={checkingStatus || cancellingPending} onClick={() => void refreshStatus()} className={secondaryButton}>
                  {checkingStatus ? <Spinner label="Checking status…" className="text-sm font-bold text-stone-800" /> : "Refresh status"}
                </button>
                <button type="button" disabled={cancellingPending || checkingStatus} onClick={() => setConfirmAction("cancel-pending")} className={secondaryButton}>
                  {cancellingPending ? <Spinner label="Cancelling session…" className="text-sm font-bold text-stone-800" /> : "Cancel attempt & retry"}
                </button>
                <button type="button" disabled={cancellingOrder || cancellingPending} onClick={() => setConfirmAction("cancel-order")} className={secondaryButton}>
                  {cancellingOrder ? "Cancelling order…" : "Cancel order"}
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button type="button" disabled={busy} onClick={() => void pay()} className={primaryButton}>
                {busy && busyAction === "pay" ? <Spinner label="Opening Stripe Checkout…" className="text-sm font-bold text-white" /> : order.paymentStatus === "failed" ? "Retry payment" : "Pay securely"}
              </button>
              <button type="button" disabled={cancellingOrder} onClick={() => setConfirmAction("cancel-order")} className={secondaryButton}>
                {cancellingOrder ? "Cancelling order…" : "Cancel order"}
              </button>
              {(payment === "verification-pending" || payment === "success") && (
                <button type="button" disabled={checkingStatus} onClick={() => void refreshStatus()} className={secondaryButton}>
                  {checkingStatus ? <Spinner label="Checking status…" className="text-sm font-bold text-stone-800" /> : "Refresh status"}
                </button>
              )}
              <p className="w-full text-xs text-stone-500">You will be redirected to Stripe Checkout (Test Mode). Status updates only after backend verification.</p>
            </div>
          )
        )}
        {order.status === "shipped" && (
          <button type="button" disabled={busy} onClick={() => void updateStatus("delivered")} className={`mt-5 ${primaryButton}`}>
            {busy && busyAction === "delivered" ? <Spinner label="Updating…" className="text-sm font-bold text-white" /> : "Mark as delivered"}
          </button>
        )}
        {order.paymentStatus === "paid" && !["cancelled", "refunded"].includes(order.status) && (
          <div className="mt-5 border-t border-stone-100 pt-4">
            {order.refundRequests?.map((refund) => (
              <p key={refund.id} className="mb-2 text-sm text-stone-600">Refund request: <span className="font-semibold capitalize">{refund.status}</span></p>
            ))}
            {!order.refundRequests?.some((refund) => refund.status === "pending" || refund.status === "processing") && (
              <button type="button" disabled={requestingRefund} onClick={() => setConfirmAction("refund")} className={secondaryButton}>
                {requestingRefund ? "Submitting request…" : "Request refund"}
              </button>
            )}
            <p className="mt-2 text-xs text-stone-500">Refund requests are reviewed by an administrator. An approved request is refunded through Stripe.</p>
          </div>
        )}
        {paidPayment && <p className="mt-4 text-xs text-stone-500">Receipt download is a plain-text record; PDF invoice generation is not included.</p>}
      </section>

      <OrderTimeline order={order} />
      {order.status === "delivered" && order.paymentStatus === "paid" && <OrderReviewSection orderId={order.id} review={order.review ?? null} onSubmitted={() => setRefresh((value) => value + 1)} />}
      <ConfirmDialog
        open={confirmAction !== ""}
        title={confirmAction === "cancel-pending" ? "Cancel pending checkout attempt?" : confirmAction === "cancel-order" ? "Cancel order?" : "Request refund?"}
        description={
          confirmAction === "cancel-pending"
            ? "This cancels the pending Stripe Checkout attempt so you can retry payment. The order itself stays open."
            : confirmAction === "cancel-order"
              ? "This cancels the order and any pending checkout attempt. If Stripe has already confirmed payment, the order cannot be cancelled and must use the refund request workflow."
              : "An administrator will review this refund request. The order and payment are marked refunded only after Stripe confirms a full refund."
        }
        confirmLabel={confirmAction === "cancel-pending" ? "Cancel attempt" : confirmAction === "cancel-order" ? "Cancel order" : "Request refund"}
        onConfirm={() => {
          const action = confirmAction;
          setConfirmAction("");
          if (action === "cancel-pending") void cancelPending();
          else if (action === "cancel-order") void cancelOrder();
          else if (action === "refund") void requestRefund();
        }}
        onCancel={() => setConfirmAction("")}
      />
    </main>
  );
}

type TimelineState = "done" | "current" | "upcoming" | "blocked";

function OrderTimeline({ order }: { order: Order }) {
  const sequence = ["pending", "confirmed", "shipped", "delivered"];
  const terminal = order.status === "cancelled" || order.status === "refunded";
  const position = terminal ? -1 : sequence.indexOf(order.status);
  const paymentState: TimelineState = order.paymentStatus === "paid" ? "done" : order.paymentStatus === "unpaid" ? "current" : "blocked";
  const paymentLabel = order.paymentStatus === "paid" ? "Payment verified" : order.paymentStatus === "failed" ? "Payment failed" : order.paymentStatus === "refunded" ? "Payment refunded" : "Awaiting payment";
  const steps: Array<{ label: string; state: TimelineState; detail?: string }> = [
    { label: "Order placed", state: "done", detail: new Date(order.createdAt).toLocaleString() },
    { label: paymentLabel, state: paymentState, detail: `Payment status: ${order.paymentStatus}` },
  ];
  if (terminal) steps.push({ label: order.status === "cancelled" ? "Order cancelled" : "Order refunded", state: "blocked" });
  else sequence.slice(1).forEach((status, offset) => steps.push({ label: status[0].toUpperCase() + status.slice(1), state: position > offset + 1 ? "done" : position === offset + 1 ? "current" : "upcoming" }));
  const marker: Record<TimelineState, string> = { done: "bg-emerald-700 text-white", current: "bg-amber-100 text-amber-900", upcoming: "bg-stone-100 text-stone-500", blocked: "bg-red-100 text-red-800" };
  const stateLabel: Record<TimelineState, string> = { done: "completed", current: "current", upcoming: "upcoming", blocked: "attention" };
  return (
    <section className="mt-5 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <h2 className="font-bold text-stone-950">Order timeline</h2>
      <ol className="mt-3 space-y-2 text-sm">
        {steps.map((step) => (
          <li key={step.label} className="flex flex-wrap items-start gap-3">
            <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${marker[step.state]}`} aria-hidden="true">{step.state === "done" ? "✓" : "•"}</span>
            <span>
              <strong>{step.label}</strong> <span className="text-xs capitalize text-stone-500">({stateLabel[step.state]})</span>
              {step.detail && <span className="block text-xs text-stone-500">{step.detail}</span>}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-stone-500">Last updated {new Date(order.updatedAt).toLocaleString()}. Individual transition timestamps are not stored in the order schema.</p>
    </section>
  );
}

type SellerSale = { id: string; listingTitle: string; buyer: { name: string; email: string } | null; amount: number; paymentStatus: string; status: string; createdAt: string; payments: Payment[] };

export function SellerSales() {
  const [orders, setOrders] = useState<SellerSale[] | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [shippingId, setShippingId] = useState("");

  useEffect(() => {
    let active = true;
    protectedApi<{ orders: SellerSale[] }>("/api/seller/orders")
      .then((data) => { if (active) { setOrders(data.orders); setError(""); } })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : "Could not load sales.";
        setError(message);
        toast.error(message);
      });
    return () => { active = false; };
  }, [refresh]);

  async function ship(id: string) {
    setShippingId(id);
    setError("");
    try {
      await protectedApi(`/api/orders/${encodeURIComponent(id)}/shipped`, { method: "PATCH" });
      toast.success("Order marked as shipped.");
      setRefresh((value) => value + 1);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not mark shipment.";
      setError(message);
      toast.error(message);
    } finally {
      setShippingId("");
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
      <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-800">Seller workspace</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-stone-950 sm:text-4xl">Sales & received orders</h1>
      <p className="mt-2 max-w-2xl text-stone-600">You can mark paid, confirmed orders as shipped. Delivery confirmation is handled by the buyer.</p>
      {error && <Alert>{error}</Alert>}
      {!orders && !error && <div role="status" className="mt-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"><Spinner label="Loading sales…" /></div>}
      {orders?.length === 0 && <div className="mt-6"><Empty>No sales yet. Orders for your approved listings will appear here.</Empty></div>}
      {!!orders?.length && (
        <div className="mt-6 grid gap-3">
          {orders.map((order) => (
            <article key={order.id} className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <h2 className="font-bold text-stone-900">{order.listingTitle}</h2>
                  <p className="mt-1 text-sm text-stone-700">Buyer: {order.buyer?.name ?? "Unavailable"} · {order.buyer?.email ?? ""}</p>
                  <p className="mt-1 text-sm text-stone-800">{money(order.amount)}</p>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs font-bold">
                    <span className={`rounded-full px-2.5 py-1 capitalize ${statusTone[order.paymentStatus] ?? "bg-stone-100 text-stone-700"}`}>Payment: {order.paymentStatus}</span>
                    <span className={`rounded-full px-2.5 py-1 capitalize ${statusTone[order.status] ?? "bg-stone-100 text-stone-700"}`}>Order: {order.status}</span>
                  </div>
                  <p className="mt-2 break-words text-xs text-stone-500">
                    Payment history: {order.payments.length ? order.payments.map((item) => `${item.transactionId} (${item.status})`).join(" · ") : "No attempts"}
                  </p>
                </div>
                {order.status === "confirmed" && order.paymentStatus === "paid" && (
                  <button type="button" disabled={shippingId === order.id} onClick={() => void ship(order.id)} className={primaryButton}>
                    {shippingId === order.id ? <Spinner label="Updating…" className="text-sm font-bold text-white" /> : "Mark shipped"}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}

export function AdminOrders() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [orders, setOrders] = useState<Array<{ id: string; buyer: { name: string; email: string } | null; listingTitle: string; amount: number; status: string; paymentStatus: string; createdAt: string }> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    if (paymentStatus) params.set("paymentStatus", paymentStatus);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    protectedApi<{ orders: NonNullable<typeof orders> }>(`/api/admin/orders?${params}`)
      .then((data) => { if (active) { setOrders(data.orders); setError(""); } })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : "Could not load orders.";
        setError(message);
        toast.error(message);
      });
    return () => { active = false; };
  }, [q, status, paymentStatus, from, to]);

  return (
    <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
      <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-800">Administration</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-stone-950 sm:text-4xl">All orders</h1>
      <p className="mt-2 text-stone-600">Search orders and filter by order status, payment status, or date range.</p>
      <div className="mt-6 grid gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:grid-cols-2 sm:p-5 lg:grid-cols-5">
        <Input label="Order ID or user" value={q} onChange={setQ} />
        <Select label="Order status" value={status} onChange={setStatus} options={["pending", "confirmed", "shipped", "delivered", "cancelled", "refunded"]} />
        <Select label="Payment status" value={paymentStatus} onChange={setPaymentStatus} options={["unpaid", "paid", "failed", "refunded"]} />
        <Input label="From date" value={from} onChange={setFrom} type="date" />
        <Input label="To date" value={to} onChange={setTo} type="date" />
      </div>
      {error && <Alert>{error}</Alert>}
      {!orders && !error && <div role="status" className="mt-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"><Spinner label="Loading orders…" /></div>}
      {orders?.length === 0 && <div className="mt-6"><Empty>No orders match these filters.</Empty></div>}
      {!!orders?.length && (
        <div className="mt-6 overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm">
          <table className="w-full min-w-[820px] text-left text-sm">
            <caption className="sr-only">All orders with buyer, listing, amount, status, and date</caption>
            <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
              <tr><th className="p-3">Order</th><th className="p-3">Buyer</th><th className="p-3">Listing</th><th className="p-3">Amount</th><th className="p-3">Statuses</th><th className="p-3">Date</th></tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {orders.map((order) => (
                <tr key={order.id} className="transition hover:bg-stone-50/60">
                  <td className="p-3"><Link href={`/dashboard/admin/orders/${order.id}`} className="font-mono text-xs font-semibold text-emerald-800 hover:underline">{order.id}</Link></td>
                  <td className="p-3">{order.buyer?.name ?? "Unavailable"}<br /><span className="text-xs text-stone-500">{order.buyer?.email}</span></td>
                  <td className="p-3 font-medium text-stone-900">{order.listingTitle}</td>
                  <td className="p-3 font-semibold tabular-nums">{money(order.amount)}</td>
                  <td className="p-3"><span className="capitalize">{order.status}</span> · <span className="capitalize">{order.paymentStatus}</span></td>
                  <td className="p-3 text-stone-600">{new Date(order.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

export function AdminOrderDetail({ orderId }: { orderId: string }) {
  const [order, setOrder] = useState<{
    amount: number; status: string; paymentStatus: string;
    buyer: { name: string; email: string } | null;
    seller: { name: string; email: string } | null;
    listing: { title: string; description: string; price: number } | null;
    payments: Payment[];
    refundRequests: Array<{ id: string; status: string; requestedAt: string; reviewedAt?: string }> ;
  } | null>(null);
  const [error, setError] = useState("");
  const [busyRefund, setBusyRefund] = useState("");
  const [confirmRefund, setConfirmRefund] = useState<{ id: string; decision: "approved" | "rejected" } | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    protectedApi<{ order: NonNullable<typeof order> }>(`/api/admin/orders/${encodeURIComponent(orderId)}`)
      .then((data) => { if (active) setOrder(data.order); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load order."); });
    return () => { active = false; };
  }, [orderId, refresh]);

  async function decideRefund(requestId: string, decision: "approved" | "rejected") {
    setBusyRefund(requestId);
    setError("");
    try {
      await protectedApi(`/api/payments/admin/orders/${encodeURIComponent(orderId)}/refunds/${encodeURIComponent(requestId)}`, {
        method: "PATCH", body: JSON.stringify({ decision }),
      });
      toast.success(decision === "approved" ? "Stripe refund confirmed." : "Refund request rejected.");
      setRefresh((value) => value + 1);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Refund request could not be processed.";
      setError(message);
      toast.error(message);
      setRefresh((value) => value + 1);
    } finally { setBusyRefund(""); }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Link href="/dashboard/admin/orders" className="text-sm font-bold text-emerald-800 hover:underline">← All orders</Link>
      <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-stone-950">Order details</h1>
      {error && <Alert>{error}</Alert>}
      {!order && !error && <div role="status" className="mt-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"><Spinner label="Loading order…" /></div>}
      {order && (
        <div className="mt-6 space-y-4">
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <p className="font-bold text-stone-900">{order.listing?.title ?? "Listing removed"}</p>
            <p className="mt-2 text-stone-800">{money(order.amount)} · <span className="capitalize">{order.status} · {order.paymentStatus}</span></p>
            <p className="mt-3 text-sm text-stone-700">Buyer: {order.buyer?.name} ({order.buyer?.email})</p>
            <p className="text-sm text-stone-700">Seller: {order.seller?.name} ({order.seller?.email})</p>
          </section>
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="font-bold text-stone-900">Payments</h2>
            {order.payments.length ? order.payments.map((item) => (
              <p key={item.id} className="mt-2 break-words text-sm text-stone-700">{item.transactionId} · {item.method} · {money(item.amount)} · {item.status}</p>
            )) : <p className="mt-2 text-sm text-stone-500">No payment attempts for this order.</p>}
          </section>
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="font-bold text-stone-900">Refund requests</h2>
            {order.refundRequests.length ? order.refundRequests.map((refund) => (
              <div key={refund.id} className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-100 p-3">
                <p className="text-sm text-stone-700">Requested {new Date(refund.requestedAt).toLocaleString()} · <span className="font-semibold capitalize">{refund.status}</span></p>
                {refund.status === "pending" && (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={busyRefund === refund.id} onClick={() => setConfirmRefund({ id: refund.id, decision: "approved" })} className={primaryButton}>
                      {busyRefund === refund.id ? "Processing Stripe refund…" : "Approve & refund"}
                    </button>
                    <button type="button" disabled={busyRefund === refund.id} onClick={() => setConfirmRefund({ id: refund.id, decision: "rejected" })} className={secondaryButton}>Reject request</button>
                  </div>
                )}
              </div>
            )) : <p className="mt-2 text-sm text-stone-500">No refund requests.</p>}
            <p className="mt-3 text-xs text-stone-500">Approval calls Stripe for a full refund. Payment and order statuses change only after Stripe confirms success.</p>
          </section>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(confirmRefund)}
        title={confirmRefund?.decision === "approved" ? "Approve and refund this request?" : "Reject refund request?"}
        description={
          confirmRefund?.decision === "approved"
            ? "This immediately calls Stripe for a full refund. The order and payment are marked refunded only after Stripe confirms success."
            : "This rejects the refund request without issuing a refund. The order and payment status stay unchanged."
        }
        confirmLabel={confirmRefund?.decision === "approved" ? "Approve & refund" : "Reject request"}
        busy={Boolean(confirmRefund && busyRefund === confirmRefund.id)}
        onConfirm={() => {
          const target = confirmRefund;
          if (!target) return;
          void decideRefund(target.id, target.decision).finally(() => setConfirmRefund(null));
        }}
        onCancel={() => { if (!busyRefund) setConfirmRefund(null); }}
      />
    </main>
  );
}

export function AdminTransactions() {
  const [data, setData] = useState<{ transactions: Array<{ id: string; transactionId: string; orderId: string; buyer: { name: string; email: string } | null; seller: { name: string; email: string } | null; amount: number; method: string; status: string }>; verifiedGrossRevenue: number; currency: string } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    protectedApi<NonNullable<typeof data>>("/api/admin/transactions")
      .then((result) => { if (active) setData(result); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load transactions."); });
    return () => { active = false; };
  }, []);

  return (
    <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
      <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-800">Administration</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-stone-950 sm:text-4xl">Transactions</h1>
      <p className="mt-2 text-stone-600">Revenue below sums verified paid transactions (gross amounts, not platform fees).</p>
      {data && (
        <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
          <p className="text-sm font-semibold text-emerald-900">Verified gross payment volume</p>
          <p className="mt-1 text-3xl font-extrabold text-emerald-950">{money(data.verifiedGrossRevenue)}</p>
        </div>
      )}
      {error && <Alert>{error}</Alert>}
      {!data && !error && <div role="status" className="mt-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"><Spinner label="Loading transactions…" /></div>}
      {data && (data.transactions.length ? (
        <div className="mt-6 overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm">
          <table className="w-full min-w-[900px] text-left text-sm">
            <caption className="sr-only">Verified and attempted payment transactions</caption>
            <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
              <tr><th className="p-3">Transaction</th><th className="p-3">Order</th><th className="p-3">Buyer</th><th className="p-3">Seller</th><th className="p-3">Amount</th><th className="p-3">Method</th><th className="p-3">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {data.transactions.map((transaction) => (
                <tr key={transaction.id} className="transition hover:bg-stone-50/60">
                  <td className="p-3 font-mono text-xs">{transaction.transactionId}</td>
                  <td className="p-3"><Link href={`/dashboard/admin/orders/${transaction.orderId}`} className="font-mono text-xs font-semibold text-emerald-800 hover:underline">{transaction.orderId}</Link></td>
                  <td className="p-3">{transaction.buyer?.name}<br /><span className="text-xs text-stone-500">{transaction.buyer?.email}</span></td>
                  <td className="p-3">{transaction.seller?.name}<br /><span className="text-xs text-stone-500">{transaction.seller?.email}</span></td>
                  <td className="p-3 font-semibold tabular-nums">{money(transaction.amount)}</td>
                  <td className="p-3">{transaction.method}</td>
                  <td className="p-3"><span className={`rounded-full px-2.5 py-1 text-xs font-bold capitalize ${statusTone[transaction.status] ?? "bg-stone-100 text-stone-700"}`}>{transaction.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="mt-6"><Empty>No transactions have been recorded yet.</Empty></div>)}
    </main>
  );
}

function Input({ label, value, onChange, type = "text", disabled = false }: { label: string; value: string; onChange: (value: string) => void; type?: string; disabled?: boolean }) {
  return <label className="block text-sm font-semibold text-stone-800">{label}<input type={type} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} className={inputClass} /></label>;
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: string[] }) {
  return (
    <label className="block text-sm font-semibold text-stone-800">{label}
      <select value={value} onChange={(event) => onChange(event.target.value)} className={inputClass}>
        <option value="">All</option>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );
}

function Alert({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{children}</p>;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-stone-600">{children}</p>;
}
