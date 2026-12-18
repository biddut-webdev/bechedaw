import { ProtectedRoute } from "@/components/auth/protected-route";
import { OrderDetail } from "@/components/orders/order-pages";

export default async function SellerPurchaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProtectedRoute role="seller"><OrderDetail orderId={id} basePath="/dashboard/seller/purchases"/></ProtectedRoute>;
}
