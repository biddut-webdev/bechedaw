import { ProtectedRoute } from "@/components/auth/protected-route";
import { ListingForm } from "@/components/listings/seller-listings";

export default function CreateListingPage() { return <ProtectedRoute role="seller"><ListingForm/></ProtectedRoute>; }
