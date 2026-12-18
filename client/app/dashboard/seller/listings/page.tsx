import { ProtectedRoute } from "@/components/auth/protected-route";
import { SellerListings } from "@/components/listings/seller-listings";

export default function SellerListingsPage() { return <ProtectedRoute role="seller"><SellerListings/></ProtectedRoute>; }
