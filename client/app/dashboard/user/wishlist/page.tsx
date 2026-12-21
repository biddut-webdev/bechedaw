import { ProtectedRoute } from "@/components/auth/protected-route";
import { WishlistPanel } from "@/components/wishlist/wishlist-panel";

export default function WishlistPage() {
  return <ProtectedRoute role={["user", "seller"]}><WishlistPanel /></ProtectedRoute>;
}
