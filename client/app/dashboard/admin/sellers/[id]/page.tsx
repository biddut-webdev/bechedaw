import { ProtectedRoute } from "@/components/auth/protected-route";
import { AdminSellerDetail } from "@/components/admin/admin-sellers";

export default async function AdminSellerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProtectedRoute role="admin"><AdminSellerDetail sellerId={id}/></ProtectedRoute>;
}
