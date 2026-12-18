import { Router } from "express";
import { getMongoDatabase } from "../../config/mongodb.ts";

export const testimonialRoutes = Router();

testimonialRoutes.get("/testimonials", async (_request, response, next) => {
  try {
    const testimonials = await getMongoDatabase().collection("reviews").aggregate([
      { $match: { comment: { $type: "string", $ne: "" } } },
      { $sort: { createdAt: -1 } },
      { $limit: 6 },
      {
        $lookup: {
          from: "users",
          localField: "reviewerId",
          foreignField: "_id",
          as: "reviewer",
        },
      },
      { $unwind: { path: "$reviewer", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 1,
          comment: 1,
          rating: 1,
          reviewerName: "$reviewer.name",
          createdAt: 1,
        },
      },
    ]).toArray();

    response.json({
      testimonials: testimonials.map((review) => ({
        id: review._id.toString(),
        comment: review.comment,
        rating: review.rating,
        reviewerName: review.reviewerName ?? "Marketplace customer",
        createdAt: review.createdAt,
      })),
    });
  } catch (error) {
    next(error);
  }
});
