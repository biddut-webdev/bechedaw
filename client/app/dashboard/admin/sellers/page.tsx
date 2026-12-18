import { ProtectedRoute } from "@/components/auth/protected-route";
import { AdminSellers } from "@/components/admin/admin-sellers";

export default function AdminSellersPage() {
  return <ProtectedRoute role="admin"><AdminSellers/></ProtectedRoute>;
}
