import { Router, type Request } from "express";
import type { Document } from "mongodb";
import { getMongoDatabase } from "../../config/mongodb.ts";
import { authenticate } from "../../middleware/authenticate.ts";
import { authorizeRole, requireApprovedSeller } from "../../middleware/authorizeRole.ts";
import { getAvailableWishlistListings } from "../users/wishlist.ts";

export const dashboardRoutes = Router();

const buyerAccess = [authenticate, authorizeRole("user", "seller")];
const sellerAccess = [authenticate, authorizeRole("seller"), requireApprovedSeller];
const adminAccess = [authenticate, authorizeRole("admin")];

type DateRange = { $gte?: Date; $lte?: Date };

function parseDateRange(query: Request["query"]): { createdAt?: DateRange; error?: string } {
  const createdAt: DateRange = {};
  if (typeof query.from === "string" && query.from.trim()) {
    const from = new Date(query.from);
    if (!Number.isFinite(from.getTime())) return { error: "Invalid from date." };
    createdAt.$gte = from;
  }
  if (typeof query.to === "string" && query.to.trim()) {
    const to = new Date(query.to);
    if (!Number.isFinite(to.getTime())) return { error: "Invalid to date." };
    if (/^\d{4}-\d{2}-\d{2}$/.test(query.to.trim())) to.setUTCHours(23, 59, 59, 999);
    createdAt.$lte = to;
  }
  if (Object.keys(createdAt).length === 0) return {};
  if (createdAt.$gte && createdAt.$lte && createdAt.$gte > createdAt.$lte) {
    return { error: "from date must be before to date." };
  }
  return { createdAt };
}

function hasDateRange(range?: DateRange): range is DateRange {
  return Boolean(range && Object.keys(range).length);
}

function rangeFilter(range?: DateRange): { createdAt?: DateRange } {
  return hasDateRange(range) ? { createdAt: range } : {};
}

const monthKey = { $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: "UTC" } };

function listingSummaryPipeline(match: Document) {
  return [
    { $match: match },
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              active: { $sum: { $cond: [{ $in: ["$status", ["approved", "active"]] }, 1, 0] } },
              approved: { $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] } },
              pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
              sold: { $sum: { $cond: [{ $eq: ["$status", "sold"] }, 1, 0] } },
              rejected: { $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] } },
            },
          },
          {
            $project: {
              _id: 0,
              total: 1,
              active: 1,
              approved: 1,
              pending: 1,
              sold: 1,
              rejected: 1,
            },
          },
        ],
        byStatus: [
          { $group: { _id: "$status", count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
          { $project: { _id: 0, status: "$_id", count: 1 } },
        ],
        monthly: [
          { $group: { _id: monthKey, listings: { $sum: 1 } } },
          { $sort: { _id: 1 } },
          { $project: { _id: 0, month: "$_id", listings: 1 } },
        ],
      },
    },
  ];
}

const emptyListingSummary = { total: 0, active: 0, approved: 0, pending: 0, sold: 0, rejected: 0 };

dashboardRoutes.get("/user", ...buyerAccess, async (request, response, next) => {
  try {
    const db = getMongoDatabase();
    const userId = request.authUser!._id;
    const [orderStatsRows, userRow, recentOrders, recentReviews] = await Promise.all([
      db.collection("orders").aggregate([
        { $match: { buyerId: userId } },
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },
            totalSpent: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ["$paymentStatus", "paid"] },
                      { $not: [{ $in: ["$status", ["cancelled", "refunded"]] }] },
                    ],
                  },
                  "$amount",
                  0,
                ],
              },
            },
          },
        },
        { $project: { _id: 0, totalOrders: 1, totalSpent: { $round: ["$totalSpent", 2] } } },
      ]).toArray(),
      db.collection("users").findOne({ _id: userId }, { projection: { wishlist: 1 } }),
      db.collection("orders").aggregate([
        { $match: { buyerId: userId } },
        { $sort: { createdAt: -1 } },
        { $limit: 5 },
        { $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" } },
        { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 0,
            id: { $toString: "$_id" },
            listingId: { $toString: "$listingId" },
            listingTitle: { $ifNull: ["$listing.title", "Listing removed"] },
            amount: 1,
            status: 1,
            paymentStatus: 1,
            createdAt: 1,
          },
        },
      ]).toArray(),
      db.collection("reviews").aggregate([
        { $match: { reviewerId: userId } },
        { $sort: { createdAt: -1 } },
        { $limit: 5 },
        { $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" } },
        { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
        { $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" } },
        { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 0,
            id: { $toString: "$_id" },
            orderId: { $toString: "$orderId" },
            listingId: { $toString: "$listingId" },
            listingTitle: { $ifNull: ["$listing.title", "Listing removed"] },
            sellerName: {
              $ifNull: ["$seller.businessName", { $ifNull: ["$seller.name", "Seller unavailable"] }],
            },
            rating: 1,
            comment: 1,
            createdAt: 1,
          },
        },
      ]).toArray(),
    ]);

    const wishlistListings = await getAvailableWishlistListings(db, userRow?.wishlist);

    response.json({
      stats: {
        totalOrders: orderStatsRows[0]?.totalOrders ?? 0,
        totalSpent: orderStatsRows[0]?.totalSpent ?? 0,
        wishlistCount: wishlistListings.length,
      },
      recentOrders,
      recentReviews,
      currency: "BDT",
    });
  } catch (error) { next(error); }
});

dashboardRoutes.get("/seller", ...sellerAccess, async (request, response, next) => {
  try {
    const rangeResult = parseDateRange(request.query);
    if (rangeResult.error) { response.status(400).json({ error: rangeResult.error }); return; }
    const range = rangeResult.createdAt;
    const db = getMongoDatabase();
    const sellerId = request.authUser!._id;
    const orderMatch: Document = { sellerId, ...rangeFilter(range) };
    const revenueRange: Document = { status: "paid", ...rangeFilter(range) };

    const [listingRows, orderStatsRows, revenueRows, monthlyRevenue, recentOrders] = await Promise.all([
      db.collection("listings").aggregate(listingSummaryPipeline({ sellerId, ...rangeFilter(range) })).toArray(),
      db.collection("orders").aggregate([
        { $match: orderMatch },
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },
            pendingShipments: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ["$status", "confirmed"] }, { $eq: ["$paymentStatus", "paid"] }] },
                  1,
                  0,
                ],
              },
            },
          },
        },
        { $project: { _id: 0, totalOrders: 1, pendingShipments: 1 } },
      ]).toArray(),
      db.collection("payments").aggregate([
        { $match: revenueRange },
        { $lookup: { from: "orders", localField: "orderId", foreignField: "_id", as: "order" } },
        { $unwind: "$order" },
        { $match: { "order.sellerId": sellerId } },
        { $group: { _id: null, totalRevenue: { $sum: "$amount" } } },
        { $project: { _id: 0, totalRevenue: { $round: ["$totalRevenue", 2] } } },
      ]).toArray(),
      db.collection("payments").aggregate([
        { $match: revenueRange },
        { $lookup: { from: "orders", localField: "orderId", foreignField: "_id", as: "order" } },
        { $unwind: "$order" },
        { $match: { "order.sellerId": sellerId } },
        { $group: { _id: monthKey, revenue: { $sum: "$amount" } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, month: "$_id", revenue: { $round: ["$revenue", 2] } } },
      ]).toArray(),
      db.collection("orders").aggregate([
        { $match: orderMatch },
        { $sort: { createdAt: -1 } },
        { $limit: 5 },
        { $lookup: { from: "users", localField: "buyerId", foreignField: "_id", as: "buyer" } },
        { $unwind: { path: "$buyer", preserveNullAndEmptyArrays: true } },
        { $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" } },
        { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 0,
            id: { $toString: "$_id" },
            listingId: { $toString: "$listingId" },
            listingTitle: { $ifNull: ["$listing.title", "Listing removed"] },
            buyerName: { $ifNull: ["$buyer.name", "Buyer unavailable"] },
            buyerEmail: { $ifNull: ["$buyer.email", ""] },
            amount: 1,
            status: 1,
            paymentStatus: 1,
            createdAt: 1,
          },
        },
      ]).toArray(),
    ]);

    const listingFacet = (listingRows[0] ?? {}) as { summary?: Document[]; byStatus?: Document[] };
    response.json({
      stats: {
        listings: (listingFacet.summary?.[0] as Document | undefined) ?? emptyListingSummary,
        totalOrders: orderStatsRows[0]?.totalOrders ?? 0,
        totalRevenue: revenueRows[0]?.totalRevenue ?? 0,
        pendingShipments: orderStatsRows[0]?.pendingShipments ?? 0,
      },
      listingStatusDistribution: listingFacet.byStatus ?? [],
      recentOrders,
      monthlyRevenue,
      currency: "BDT",
    });
  } catch (error) { next(error); }
});

dashboardRoutes.get("/admin", ...adminAccess, async (request, response, next) => {
  try {
    const rangeResult = parseDateRange(request.query);
    if (rangeResult.error) { response.status(400).json({ error: rangeResult.error }); return; }
    const range = rangeResult.createdAt;
    const db = getMongoDatabase();
    const dated = rangeFilter(range);
    const revenueMatch: Document = { status: "paid", ...dated };

    const usersMatch: Document = { role: { $in: ["user", "seller"] }, ...dated };
    const listingMatch: Document = dated;
    const orderMatch: Document = dated;
    const applicationMatch: Document = dated;

    const categoryMatch: Document = hasDateRange(range)
      ? { $and: [{ $expr: { $eq: ["$categoryId", "$$categoryId"] } }, { createdAt: range }] }
      : { $expr: { $eq: ["$categoryId", "$$categoryId"] } };

    const [userRows, listingRows, orderRows, paymentRows, categoryRows, applicationRows, approvalRows, sellerRows] = await Promise.all([
      db.collection("users").aggregate([
        { $match: usersMatch },
        {
          $group: {
            _id: null,
            totalUsers: { $sum: { $cond: [{ $eq: ["$role", "user"] }, 1, 0] } },
            approvedSellers: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ["$role", "seller"] }, { $eq: ["$sellerStatus", "approved"] }] },
                  1,
                  0,
                ],
              },
            },
            pendingSellers: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ["$role", "seller"] }, { $eq: ["$sellerStatus", "pending"] }] },
                  1,
                  0,
                ],
              },
            },
            rejectedSellers: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ["$role", "seller"] }, { $eq: ["$sellerStatus", "rejected"] }] },
                  1,
                  0,
                ],
              },
            },
          },
        },
        {
          $project: {
            _id: 0,
            totalUsers: 1,
            sellers: {
              total: { $add: ["$pendingSellers", "$approvedSellers"] },
              pending: "$pendingSellers",
              approved: "$approvedSellers",
              rejected: "$rejectedSellers",
            },
          },
        },
      ]).toArray(),
      db.collection("listings").aggregate(listingSummaryPipeline(listingMatch)).toArray(),
      db.collection("orders").aggregate([
        { $match: orderMatch },
        {
          $facet: {
            summary: [
              { $group: { _id: null, totalOrders: { $sum: 1 } } },
              { $project: { _id: 0, totalOrders: 1 } },
            ],
            monthly: [
              { $group: { _id: monthKey, orders: { $sum: 1 } } },
              { $sort: { _id: 1 } },
              { $project: { _id: 0, month: "$_id", orders: 1 } },
            ],
          },
        },
      ]).toArray(),
      db.collection("payments").aggregate([
        { $match: revenueMatch },
        {
          $facet: {
            summary: [
              { $group: { _id: null, totalRevenue: { $sum: "$amount" } } },
              { $project: { _id: 0, totalRevenue: { $round: ["$totalRevenue", 2] } } },
            ],
            monthly: [
              { $group: { _id: monthKey, revenue: { $sum: "$amount" } } },
              { $sort: { _id: 1 } },
              { $project: { _id: 0, month: "$_id", revenue: { $round: ["$revenue", 2] } } },
            ],
          },
        },
      ]).toArray(),
      db.collection("categories").aggregate([
        {
          $lookup: {
            from: "listings",
            let: { categoryId: "$_id" },
            pipeline: [{ $match: categoryMatch }],
            as: "listingDocs",
          },
        },
        {
          $project: {
            _id: 0,
            id: { $toString: "$_id" },
            name: 1,
            listingCount: { $size: "$listingDocs" },
          },
        },
        { $sort: { listingCount: -1, name: 1 } },
        { $limit: 10 },
      ]).toArray(),
      db.collection("sellerApplications").aggregate([
        { $match: applicationMatch },
        {
          $facet: {
            summary: [
              {
                $group: {
                  _id: null,
                  total: { $sum: 1 },
                  pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
                  approved: { $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] } },
                  rejected: { $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] } },
                },
              },
              { $project: { _id: 0, total: 1, pending: 1, approved: 1, rejected: 1 } },
            ],
            monthly: [
              {
                $group: {
                  _id: monthKey,
                  total: { $sum: 1 },
                  pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
                  approved: { $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] } },
                  rejected: { $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] } },
                },
              },
              { $sort: { _id: 1 } },
              { $project: { _id: 0, month: "$_id", total: 1, pending: 1, approved: 1, rejected: 1 } },
            ],
          },
        },
      ]).toArray(),
      db.collection("sellerApplications").aggregate([
        {
          $match: {
            status: { $in: ["approved", "rejected"] },
            reviewedAt: { $type: "date", ...(hasDateRange(range) ? range : {}) },
          },
        },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$reviewedAt", timezone: "UTC" } },
            approved: { $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] } },
            rejected: { $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, month: "$_id", approved: 1, rejected: 1 } },
      ]).toArray(),
      db.collection("users").aggregate([
        { $match: { role: "seller" } },
        {
          $lookup: {
            from: "listings",
            let: { sellerId: "$_id" },
            pipeline: [
              {
                $match: {
                  $and: [{ $expr: { $eq: ["$sellerId", "$$sellerId"] } }, ...(hasDateRange(range) ? [{ createdAt: range }] : [])],
                },
              },
              { $count: "count" },
            ],
            as: "listingStats",
          },
        },
        {
          $lookup: {
            from: "orders",
            let: { sellerId: "$_id" },
            pipeline: [
              {
                $match: {
                  $and: [{ $expr: { $eq: ["$sellerId", "$$sellerId"] } }, ...(hasDateRange(range) ? [{ createdAt: range }] : [])],
                },
              },
              { $count: "count" },
            ],
            as: "orderStats",
          },
        },
        {
          $lookup: {
            from: "payments",
            let: { sellerId: "$_id" },
            pipeline: [
              { $match: revenueMatch },
              { $lookup: { from: "orders", localField: "orderId", foreignField: "_id", as: "order" } },
              { $unwind: "$order" },
              {
                $match: {
                  $and: [
                    { $expr: { $eq: ["$order.sellerId", "$$sellerId"] } },
                  ],
                },
              },
              { $group: { _id: null, total: { $sum: "$amount" } } },
            ],
            as: "revenueStats",
          },
        },
        {
          $project: {
            _id: 0,
            id: { $toString: "$_id" },
            name: 1,
            email: 1,
            businessName: 1,
            sellerStatus: 1,
            listings: { $ifNull: [{ $arrayElemAt: ["$listingStats.count", 0] }, 0] },
            orders: { $ifNull: [{ $arrayElemAt: ["$orderStats.count", 0] }, 0] },
            revenue: {
              $round: [{ $ifNull: [{ $arrayElemAt: ["$revenueStats.total", 0] }, 0] }, 2],
            },
          },
        },
        { $sort: { revenue: -1, orders: -1, name: 1 } },
      ]).toArray(),
    ]);

    const userRow = userRows[0] ?? {};
    const listingFacet = (listingRows[0] ?? {}) as {
      summary?: Document[];
      byStatus?: Document[];
      monthly?: Document[];
    };
    const orderFacet = (orderRows[0] ?? {}) as { summary?: Document[]; monthly?: Document[] };
    const paymentFacet = (paymentRows[0] ?? {}) as { summary?: Document[]; monthly?: Document[] };
    const applicationFacet = (applicationRows[0] ?? {}) as {
      summary?: Document[];
      monthly?: Document[];
    };
    const applicationSummary = (applicationFacet.summary?.[0] as Document | undefined) ?? {
      total: 0, pending: 0, approved: 0, rejected: 0,
    };

    response.json({
      stats: {
        totalUsers: userRow.totalUsers ?? 0,
        sellers: userRow.sellers ?? { total: 0, pending: 0, approved: 0, rejected: 0 },
        listings: (listingFacet.summary?.[0] as Document | undefined) ?? emptyListingSummary,
        totalOrders: orderFacet.summary?.[0]?.totalOrders ?? 0,
        totalRevenue: paymentFacet.summary?.[0]?.totalRevenue ?? 0,
      },
      listingStatusDistribution: listingFacet.byStatus ?? [],
      monthlyListings: listingFacet.monthly ?? [],
      monthlyOrders: orderFacet.monthly ?? [],
      monthlyRevenue: paymentFacet.monthly ?? [],
      popularCategories: categoryRows,
      sellerApplications: {
        ...applicationSummary,
        monthly: applicationFacet.monthly ?? [],
        approvals: approvalRows,
      },
      sellerPerformance: sellerRows,
      currency: "BDT",
    });
  } catch (error) { next(error); }
});
