import { ProtectedRoute } from "@/components/auth/protected-route";
import { OrderDetail } from "@/components/orders/order-pages";

export default async function BuyerOrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ payment?: string }>;
}) {
  const { id } = await params;
  const { payment = "" } = await searchParams;
  return <ProtectedRoute role={["user", "seller"]}><OrderDetail orderId={id} payment={payment} /></ProtectedRoute>;
}
