import { ProtectedRoute } from "@/components/auth/protected-route";
import { AdminOrderDetail } from "@/components/orders/order-pages";

export default async function AdminOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProtectedRoute role="admin"><AdminOrderDetail orderId={id}/></ProtectedRoute>;
}
