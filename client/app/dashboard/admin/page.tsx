import { ProtectedRoute } from "@/components/auth/protected-route";
import { AdminDashboard } from "@/components/dashboard/dashboard-overviews";

export default function AdminDashboardPage() {
  return <ProtectedRoute role="admin"><AdminDashboard /></ProtectedRoute>;
}
