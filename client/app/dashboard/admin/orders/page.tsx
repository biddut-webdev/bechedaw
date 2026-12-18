import { ProtectedRoute } from "@/components/auth/protected-route";
import { AdminOrders } from "@/components/orders/order-pages";

export default function AdminOrdersPage() { return <ProtectedRoute role="admin"><AdminOrders/></ProtectedRoute>; }
