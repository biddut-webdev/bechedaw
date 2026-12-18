import { ProtectedRoute } from "@/components/auth/protected-route";
import { BuyerDashboard } from "@/components/dashboard/dashboard-overviews";

export default function UserDashboardPage() {
  return <ProtectedRoute role="user"><BuyerDashboard /></ProtectedRoute>;
}
