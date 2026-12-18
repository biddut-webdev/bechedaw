import { ProtectedRoute } from "@/components/auth/protected-route";
import { Checkout } from "@/components/orders/order-pages";

export default async function CheckoutPage({ params }: { params: Promise<{ listingId: string }> }) {
  const { listingId } = await params;
  return <ProtectedRoute role={["user", "seller"]}><Checkout listingId={listingId}/></ProtectedRoute>;
}
