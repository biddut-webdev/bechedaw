import { ProtectedRoute } from "@/components/auth/protected-route";
import { BuyerOrders } from "@/components/orders/order-pages";

export default function BuyerOrdersPage() { return <ProtectedRoute role={["user", "seller"]}><BuyerOrders/></ProtectedRoute>; }
