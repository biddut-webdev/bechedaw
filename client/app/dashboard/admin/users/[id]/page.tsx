import { ProtectedRoute } from "@/components/auth/protected-route";
import { AdminUserDetail } from "@/components/admin/admin-users";

export default async function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProtectedRoute role="admin"><AdminUserDetail userId={id}/></ProtectedRoute>;
}
