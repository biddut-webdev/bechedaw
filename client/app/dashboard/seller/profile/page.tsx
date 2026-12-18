import { ProtectedRoute } from "@/components/auth/protected-route";
import { SellerProfile } from "@/components/profile/profile-panels";

export default function SellerProfilePage() {
  return <ProtectedRoute role="seller"><SellerProfile /></ProtectedRoute>;
}
