import cors from "cors";
import express from "express";
import { getClientOrigin } from "./config/env.ts";
import { connectMongo } from "./config/mongodb.ts";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.ts";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./config/auth.ts";
import { healthRoutes } from "./modules/health/health.routes.ts";
import { userRoutes } from "./modules/users/user.routes.ts";
import { categoryRoutes } from "./modules/categories/category.routes.ts";
import { listingRoutes } from "./modules/listings/listing.routes.ts";
import { testimonialRoutes } from "./modules/reviews/testimonial.routes.ts";
import { reviewRoutes } from "./modules/reviews/review.routes.ts";
import { dashboardRoutes } from "./modules/dashboard/dashboard.routes.ts";
import { sellerApplicationRoutes } from "./modules/sellerApplications/sellerApplication.routes.ts";
import { adminRoutes } from "./modules/admin/admin.routes.ts";
import { orderRoutes, sellerOrderRoutes } from "./modules/orders/order.routes.ts";
import { paymentRoutes, stripeWebhookHandler } from "./modules/payments/payment.routes.ts";
import { assistantRoutes } from "./modules/assistant/assistant.routes.ts";
import { notificationRoutes } from "./modules/notifications/notification.routes.ts";

export const app = express();

app.use(cors({ origin: getClientOrigin(), credentials: true }));

let mongoReady: Promise<void> | undefined;

app.use((_request, _response, next) => {
  mongoReady ??= connectMongo().catch((error: unknown) => {
    mongoReady = undefined;
    throw error;
  });
  void mongoReady.then(
    () => next(),
    (error: unknown) => next(error),
  );
});

app.all("/api/auth/*splat", toNodeHandler(auth));
app.use("/api/seller-applications", express.json({ limit: "8mb" }), sellerApplicationRoutes);
app.use("/api/listings", express.json({ limit: "32mb" }));
app.post("/api/payments/webhook", express.raw({ type: "application/json", limit: "1mb" }), stripeWebhookHandler);
app.use(express.json());
app.use("/api/health", healthRoutes);
app.use("/api/users", userRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/listings", listingRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/seller", sellerOrderRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/reviews", testimonialRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/assistant", assistantRoutes);
app.use("/api/notifications", notificationRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
