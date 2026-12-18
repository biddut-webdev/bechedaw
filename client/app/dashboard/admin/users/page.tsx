import { ProtectedRoute } from "@/components/auth/protected-route";
import { AdminUsers } from "@/components/admin/admin-users";

export default function AdminUsersPage() {
  return <ProtectedRoute role="admin"><AdminUsers/></ProtectedRoute>;
}
