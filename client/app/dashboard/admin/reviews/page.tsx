import { ProtectedRoute } from "@/components/auth/protected-route";
import { AdminReviews } from "@/components/reviews/review-panels";

export default function AdminReviewsPage() {
  return <ProtectedRoute role="admin"><AdminReviews /></ProtectedRoute>;
}
