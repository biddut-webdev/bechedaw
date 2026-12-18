import { ProtectedRoute } from "@/components/auth/protected-route";
import { AdminCategories } from "@/components/admin/admin-listings";

export default function AdminCategoriesPage() { return <ProtectedRoute role="admin"><AdminCategories/></ProtectedRoute>; }
