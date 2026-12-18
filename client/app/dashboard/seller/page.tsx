import { ProtectedRoute } from "@/components/auth/protected-route";
import { SellerDashboard } from "@/components/dashboard/dashboard-overviews";

export default function SellerDashboardPage() {
  return <ProtectedRoute role="seller"><SellerDashboard /></ProtectedRoute>;
}
