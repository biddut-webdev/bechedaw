import { ProtectedRoute } from "@/components/auth/protected-route";
import { BuyerReviews } from "@/components/reviews/review-panels";

export default function BuyerReviewsPage() {
  return <ProtectedRoute role={["user", "seller"]}><BuyerReviews /></ProtectedRoute>;
}
