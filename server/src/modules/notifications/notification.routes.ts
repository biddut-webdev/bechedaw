import { Router } from "express";
import { ObjectId } from "mongodb";
import { getMongoDatabase } from "../../config/mongodb.ts";
import { authenticate } from "../../middleware/authenticate.ts";

export const notificationRoutes = Router();

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  message: string;
  createdAt: string;
  link: string;
};

function isoDate(value: unknown): string | undefined {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}

function money(value: unknown): string {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toFixed(2)} BDT` : "the agreed amount";
}

notificationRoutes.get("/", authenticate, async (request, response, next) => {
  try {
    const db = getMongoDatabase();
    const user = request.authUser!;
    const [listings, applications, salesOrders, paidOrders] = await Promise.all([
      db.collection("listings")
        .find({ sellerId: user._id, status: { $in: ["approved", "active", "rejected"] } })
        .sort({ updatedAt: -1, createdAt: -1 }).limit(100)
        .project({ title: 1, status: 1, updatedAt: 1, createdAt: 1 }).toArray(),
      db.collection("sellerApplications")
        .find({ userId: user._id, status: { $in: ["approved", "rejected"] } })
        .sort({ reviewedAt: -1, createdAt: -1 }).limit(20)
        .project({ businessName: 1, status: 1, reviewedAt: 1, createdAt: 1 }).toArray(),
      db.collection("orders")
        .find({ sellerId: user._id }).sort({ createdAt: -1 }).limit(100)
        .project({ listingId: 1, amount: 1, status: 1, paymentStatus: 1, createdAt: 1 }).toArray(),
      db.collection("orders")
        .find({ buyerId: user._id, paymentStatus: "paid" }).sort({ updatedAt: -1, createdAt: -1 }).limit(100)
        .project({ listingId: 1, amount: 1, updatedAt: 1, createdAt: 1 }).toArray(),
    ]);

    const orderListingIds = [...new Set(
      [...salesOrders, ...paidOrders].map((order) => order.listingId?.toString()).filter((id): id is string => Boolean(id && ObjectId.isValid(id))),
    )].map((id) => new ObjectId(id));
    const orderListings = orderListingIds.length
      ? await db.collection("listings").find({ _id: { $in: orderListingIds } }, { projection: { title: 1 } }).toArray()
      : [];
    const titleById = new Map(orderListings.map((listing) => [listing._id.toString(), listing.title as string]));

    const notifications: NotificationItem[] = [];

    for (const listing of listings) {
      const createdAt = isoDate(listing.updatedAt) ?? isoDate(listing.createdAt);
      if (!createdAt) continue;
      const approved = listing.status === "approved" || listing.status === "active";
      notifications.push({
        id: `listing-${approved ? "approved" : "rejected"}:${listing._id.toString()}`,
        type: approved ? "listing-approved" : "listing-rejected",
        title: approved ? "Listing approved" : "Listing rejected",
        message: approved
          ? `"${listing.title}" is now live on the marketplace.`
          : `"${listing.title}" was not approved during moderation.`,
        createdAt,
        link: "/dashboard/seller/listings",
      });
    }

    for (const application of applications) {
      const createdAt = isoDate(application.reviewedAt) ?? isoDate(application.createdAt);
      if (!createdAt) continue;
      const approved = application.status === "approved";
      notifications.push({
        id: `application-${approved ? "approved" : "rejected"}:${application._id.toString()}`,
        type: approved ? "application-approved" : "application-rejected",
        title: approved ? "Seller application approved" : "Seller application rejected",
        message: approved
          ? `Your seller application for "${application.businessName}" was approved. Seller tools are now available.`
          : `Your seller application for "${application.businessName}" was rejected.`,
        createdAt,
        link: approved ? "/dashboard/seller" : "/dashboard/user/become-seller",
      });
    }

    for (const order of salesOrders) {
      const createdAt = isoDate(order.createdAt);
      if (!createdAt) continue;
      const title = titleById.get(order.listingId?.toString()) ?? "your listing";
      notifications.push({
        id: `new-order:${order._id.toString()}`,
        type: "new-order",
        title: "New order received",
        message: `Order ${order._id.toString()} for "${title}" was placed for ${money(order.amount)}.`,
        createdAt,
        link: "/dashboard/seller/sales",
      });
    }

    for (const order of paidOrders) {
      const createdAt = isoDate(order.updatedAt) ?? isoDate(order.createdAt);
      if (!createdAt) continue;
      const title = titleById.get(order.listingId?.toString()) ?? "your listing";
      notifications.push({
        id: `payment-successful:${order._id.toString()}`,
        type: "payment-successful",
        title: "Payment successful",
        message: `Your payment of ${money(order.amount)} for "${title}" was confirmed.`,
        createdAt,
        link: `/dashboard/user/orders/${order._id.toString()}`,
      });
    }

    notifications.sort((first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt));
    response.json({ notifications: notifications.slice(0, 50) });
  } catch (error) { next(error); }
});
