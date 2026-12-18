import { ProtectedRoute } from "@/components/auth/protected-route";
import { SellerSales } from "@/components/orders/order-pages";

export default function SellerSalesPage() { return <ProtectedRoute role="seller"><SellerSales/></ProtectedRoute>; }
