import { Router } from "express";
import { ObjectId } from "mongodb";
import { getMongoDatabase } from "../../config/mongodb.ts";
import { authenticate } from "../../middleware/authenticate.ts";
import { authorizeRole } from "../../middleware/authorizeRole.ts";
import { readSellerDocument, removeSellerDocument, storeSellerDocument, type UploadedSellerDocument } from "./documentStorage.ts";

interface SellerApplicationBody {
  businessName?: unknown;
  businessDescription?: unknown;
  document?: unknown;
}

export const sellerApplicationRoutes = Router();

sellerApplicationRoutes.get(
  "/me",
  authenticate,
  authorizeRole("user", "seller"),
  async (request, response, next) => {
    try {
      const application = await getMongoDatabase().collection("sellerApplications")
        .findOne({ userId: request.authUser!._id }, { sort: { createdAt: -1 } });
      response.json({
        application: application ? {
          id: application._id.toString(),
          businessName: application.businessName,
          businessDescription: application.businessDescription,
          status: application.status,
          createdAt: application.createdAt,
          reviewedAt: application.reviewedAt,
        } : null,
      });
    } catch (error) {
      next(error);
    }
  },
);

sellerApplicationRoutes.post(
  "/",
  authenticate,
  authorizeRole("user", "seller"),
  async (request, response, next) => {
    let storedReference: string | undefined;
    try {
      if (request.authUser!.role === "seller" && !["pending", "rejected"].includes(request.authUser!.sellerStatus ?? "")) {
        response.status(403).json({ error: "Only pending or rejected seller accounts may submit an application." });
        return;
      }
      const body = request.body as SellerApplicationBody;
      if (typeof body?.businessName !== "string" || !body.businessName.trim() || body.businessName.trim().length > 120) {
        response.status(400).json({ error: "Business name is required and must be 120 characters or fewer." });
        return;
      }
      if (typeof body.businessDescription !== "string" || !body.businessDescription.trim() || body.businessDescription.trim().length > 2000) {
        response.status(400).json({ error: "Business description is required and must be 2,000 characters or fewer." });
        return;
      }
      if (
        !body.document ||
        typeof body.document !== "object" ||
        !("contentType" in body.document) ||
        !("contentBase64" in body.document) ||
        typeof body.document.contentType !== "string" ||
        typeof body.document.contentBase64 !== "string"
      ) {
        response.status(400).json({ error: "A NID or business document upload is required." });
        return;
      }

      const collection = getMongoDatabase().collection("sellerApplications");
      const latest = await collection.findOne({ userId: request.authUser!._id }, { sort: { createdAt: -1 } });
      if (latest && latest.status !== "rejected") {
        response.status(409).json({ error: "A pending or approved seller application already exists." });
        return;
      }

      const storedDocument = await storeSellerDocument(body.document as UploadedSellerDocument);
      storedReference = storedDocument.reference;
      const now = new Date();
      const application = {
        _id: new ObjectId(),
        userId: request.authUser!._id,
        businessName: body.businessName.trim(),
        businessDescription: body.businessDescription.trim(),
        nidOrDocument: storedDocument.reference,
        status: "pending" as const,
        createdAt: now,
      };
      await collection.insertOne(application);
      response.status(201).json({
        application: {
          id: application._id.toString(),
          businessName: application.businessName,
          businessDescription: application.businessDescription,
          status: application.status,
          createdAt: application.createdAt,
        },
      });
    } catch (error) {
      if (storedReference) await removeSellerDocument(storedReference).catch(() => undefined);
      if (error instanceof Error && /document|upload/i.test(error.message)) {
        response.status(400).json({ error: error.message });
        return;
      }
      next(error);
    }
  },
);

sellerApplicationRoutes.get(
  "/:applicationId/document",
  authenticate,
  authorizeRole("admin", "user", "seller"),
  async (request, response, next) => {
    try {
      const applicationId = request.params.applicationId;
      if (typeof applicationId !== "string" || !ObjectId.isValid(applicationId)) {
        response.status(404).json({ error: "Document not found." });
        return;
      }
      const application = await getMongoDatabase().collection("sellerApplications")
        .findOne({ _id: new ObjectId(applicationId) });
      if (!application) {
        response.status(404).json({ error: "Document not found." });
        return;
      }
      if (request.authUser!.role !== "admin" && !application.userId.equals(request.authUser!._id)) {
        response.status(403).json({ error: "You may only access your own application document." });
        return;
      }

      const bytes = await readSellerDocument(application.nidOrDocument);
      const extension = application.nidOrDocument.slice(application.nidOrDocument.lastIndexOf("."));
      const contentType = extension === ".pdf" ? "application/pdf" : extension === ".png" ? "image/png" : "image/jpeg";
      response.set({
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="seller-document${extension}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      }).send(bytes);
    } catch (error) {
      if (error instanceof Error && error.message === "Document not found.") {
        response.status(404).json({ error: error.message });
        return;
      }
      next(error);
    }
  },
);
