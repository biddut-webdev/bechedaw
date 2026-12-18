import { ProtectedRoute } from "@/components/auth/protected-route";
import { BuyerOrders } from "@/components/orders/order-pages";

export default function SellerPurchasesPage() { return <ProtectedRoute role="seller"><BuyerOrders basePath="/dashboard/seller/purchases"/></ProtectedRoute>; }
