import { ProtectedRoute } from "@/components/auth/protected-route";
import { ListingForm } from "@/components/listings/seller-listings";

export default async function EditListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProtectedRoute role="seller"><ListingForm listingId={id}/></ProtectedRoute>;
}
