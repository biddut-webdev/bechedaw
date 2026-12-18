import { ProtectedRoute } from "@/components/auth/protected-route";
import { AdminTransactions } from "@/components/orders/order-pages";

export default function AdminTransactionsPage() { return <ProtectedRoute role="admin"><AdminTransactions/></ProtectedRoute>; }
