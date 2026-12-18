import { ProtectedRoute } from "@/components/auth/protected-route";
import { AdminListings } from "@/components/admin/admin-listings";

export default function AdminListingsPage() { return <ProtectedRoute role="admin"><AdminListings/></ProtectedRoute>; }
