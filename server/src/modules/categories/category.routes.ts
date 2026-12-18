import { Router } from "express";
import { ObjectId } from "mongodb";
import { getMongoDatabase } from "../../config/mongodb.ts";

export const categoryRoutes = Router();

categoryRoutes.get("/", async (_request, response, next) => {
  try {
    const categories = await getMongoDatabase()
      .collection("categories")
      .find({ isActive: true })
      .sort({ name: 1 })
      .toArray();

    response.json({
      categories: categories.map((category) => ({
        id: category._id.toString(),
        name: category.name,
        description: category.description ?? "",
        image: category.image ?? "",
      })),
    });
  } catch (error) {
    next(error);
  }
});

categoryRoutes.get("/:categoryId", async (request, response, next) => {
  try {
    const categoryId = request.params.categoryId;
    if (typeof categoryId !== "string" || !ObjectId.isValid(categoryId)) {
      response.status(404).json({ error: "Category not found." });
      return;
    }

    const category = await getMongoDatabase().collection("categories").findOne({
      _id: new ObjectId(categoryId),
      isActive: true,
    });

    if (!category) {
      response.status(404).json({ error: "Category not found." });
      return;
    }

    response.json({
      category: {
        id: category._id.toString(),
        name: category.name,
        description: category.description ?? "",
        image: category.image ?? "",
      },
    });
  } catch (error) {
    next(error);
  }
});
