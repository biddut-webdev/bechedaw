import { ProtectedRoute } from "@/components/auth/protected-route";
import { BuyerProfile } from "@/components/profile/profile-panels";

export default function BuyerProfilePage() {
  return <ProtectedRoute role="user"><BuyerProfile /></ProtectedRoute>;
}
