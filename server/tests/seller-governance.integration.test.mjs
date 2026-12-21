import "dotenv/config";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MongoClient, ObjectId } from "mongodb";
import { ConnectionString } from "mongodb-connection-string-url";
import test from "node:test";
import { createMockCloudinary } from "./cloudinary-mock.mjs";

const configuredUri = process.env.MONGODB_URI;
const configuredSecret = process.env.BETTER_AUTH_SECRET;
const skipReason = !configuredUri
  ? "Set MONGODB_URI in server/.env to run S4 governance integration tests."
  : !configuredSecret || configuredSecret.length < 32
    ? "Set BETTER_AUTH_SECRET in server/.env to run S4 governance integration tests."
    : false;

test("seller applications and explicitly defined admin governance flows", {
  skip: skipReason,
  timeout: 180_000,
}, async () => {
  const databaseName = `bd_s4_${randomBytes(8).toString("hex")}`;
  const connectionString = new ConnectionString(configuredUri);
  connectionString.pathname = `/${databaseName}`;
  const isolatedUri = connectionString.toString();
  const documentDirectory = await mkdtemp(join(tmpdir(), "bechedaw-seller-docs-"));
  const cloudinary = createMockCloudinary();
  const mongo = new MongoClient(isolatedUri);
  let server;
  let closeMongo;
  let database;
  let origin;
  let port;

  try {
    globalThis.fetch = cloudinary.fetch;
    await mongo.connect();
    database = mongo.db(databaseName);
    const probe = createServer();
    await new Promise((resolve, reject) => {
      probe.once("error", reject);
      probe.listen(0, "127.0.0.1", resolve);
    });
    const probeAddress = probe.address();
    assert.ok(probeAddress && typeof probeAddress !== "string");
    port = probeAddress.port;
    await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
    process.env.MONGODB_URI = isolatedUri;
    process.env.BETTER_AUTH_URL = `http://127.0.0.1:${port}`;
    process.env.CLIENT_ORIGIN = "http://localhost:3000";
    process.env.SELLER_DOCUMENT_DIR = documentDirectory;
    process.env.CLOUDINARY_CLOUD_NAME = cloudinary.cloudName;
    process.env.CLOUDINARY_API_KEY = cloudinary.apiKey;
    process.env.CLOUDINARY_API_SECRET = cloudinary.apiSecret;
    delete process.env.CLOUDINARY_URL;
    process.env.NODE_ENV = "test";

    const [{ app }, mongodbConfig] = await Promise.all([
      import("../dist/app.js"),
      import("../dist/config/mongodb.js"),
    ]);
    closeMongo = mongodbConfig.closeMongo;
    await mongodbConfig.createMongoClient().connect();

    server = app.listen(port, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    origin = `http://127.0.0.1:${port}`;

    const applicant = await register("s4-applicant", "S4 Applicant", "buyer");
    const admin = await register("s4-admin", "S4 Admin", "buyer");
    const directSeller = await register("s4-direct-seller", "Direct Seller", "seller");
    const directApplicantSeller = await register("s4-direct-applicant-seller", "Direct Applicant Seller", "seller");
    const listingSeller = await register("s5-listing-seller", "S5 Listing Seller", "seller");
    const otherApprovedSeller = await register("s5-other-seller", "S5 Other Seller", "seller");
    const rejectApplicant = await register("s4-reject-applicant", "S4 Reject Applicant", "buyer");
    const rejectedApplicant = await register("s4-rejected-applicant", "Rejected Applicant", "buyer");
    await database.collection("users").updateOne({ _id: admin.businessUser._id }, { $set: { role: "admin" } });
    await database.collection("sellerApplications").insertOne({
      _id: new ObjectId(), userId: rejectedApplicant.businessUser._id,
      businessName: "Previously reviewed business", businessDescription: "Application status display fixture.",
      nidOrDocument: "00000000-0000-0000-0000-000000000000.pdf", status: "rejected",
      reviewedBy: admin.businessUser._id, reviewedAt: new Date(), createdAt: new Date(),
    });

    const pendingSellerMe = await call("/api/users/me", { token: directSeller.token });
    assert.equal(pendingSellerMe.status, 200);
    assert.equal(pendingSellerMe.body.user.role, "seller");
    assert.equal(pendingSellerMe.body.user.sellerStatus, "pending");
    assert.equal(pendingSellerMe.body.user.identityVerificationStatus, "unverified");
    const pendingSellerLogin = await call("/api/auth/sign-in/email", {
      method: "POST", jar: new CookieJar(), body: { email: directSeller.email, password: "GovernanceTest123" },
    });
    assert.equal(pendingSellerLogin.status, 200, "pending direct sellers can log in");
    assert.equal((await call("/api/dashboard/seller", { token: directSeller.token })).status, 403);
    assert.equal((await call("/api/listings/seller", { token: directSeller.token })).status, 403);
    assert.equal((await call("/api/orders/seller/sales", { token: directSeller.token })).status, 403);
    assert.equal((await call("/api/seller/orders", { token: directSeller.token })).status, 403);
    assert.equal((await call("/api/users/me/seller-profile", {
      method: "PATCH", token: directSeller.token, body: { businessName: "Pending direct seller" },
    })).status, 403);

    const applicationStatus = await call("/api/seller-applications/me", { token: applicant.token });
    assert.equal(applicationStatus.status, 200);
    assert.equal(applicationStatus.body.application, null);

    const pdfBytes = Buffer.from("%PDF-1.4\nS4 private seller document\n%%EOF", "ascii");
    const applicationResponse = await call("/api/seller-applications", {
      method: "POST",
      token: applicant.token,
      body: {
        businessName: "Applicant Workshop",
        businessDescription: "Repairs and resells pre-loved tools.",
        document: { contentType: "application/pdf", contentBase64: pdfBytes.toString("base64") },
      },
    });
    assert.equal(applicationResponse.status, 201, JSON.stringify(applicationResponse.body));
    const applicationId = applicationResponse.body.application.id;
    assert.equal(applicationResponse.body.application.status, "pending");

    const storedApplication = await database.collection("sellerApplications").findOne({ _id: new ObjectId(applicationId) });
    assert.ok(storedApplication);
    assert.deepEqual(
      Object.keys(storedApplication).sort(),
      ["_id", "userId", "businessName", "businessDescription", "nidOrDocument", "status", "createdAt"].sort(),
    );
    assert.equal(storedApplication.userId.toString(), applicant.businessUser._id.toString());
    assert.equal(storedApplication.status, "pending");
    assert.ok(!storedApplication.nidOrDocument.includes("/"), "only a private generated reference is stored");
    assert.deepEqual(await readFile(join(documentDirectory, storedApplication.nidOrDocument)), pdfBytes);

    const applicationPage = await call("/api/seller-applications/me", { token: applicant.token });
    assert.equal(applicationPage.body.application.id, applicationId);
    assert.equal(applicationPage.body.application.status, "pending");
    const rejectedStatus = await call("/api/seller-applications/me", { token: rejectedApplicant.token });
    assert.equal(rejectedStatus.body.application.status, "rejected");

    const rejectApplicationResponse = await call("/api/seller-applications", {
      method: "POST",
      token: rejectApplicant.token,
      body: {
        businessName: "Rejected Upgrade Shop",
        businessDescription: "Upgrade application awaiting admin rejection.",
        document: { contentType: "application/pdf", contentBase64: pdfBytes.toString("base64") },
      },
    });
    assert.equal(rejectApplicationResponse.status, 201, JSON.stringify(rejectApplicationResponse.body));
    const rejectApplicationId = rejectApplicationResponse.body.application.id;
    const rejectUserBefore = await database.collection("users").findOne({ _id: rejectApplicant.businessUser._id });
    assert.equal((await call(`/api/admin/seller-applications/${rejectApplicationId}/reject`, { method: "PATCH" })).status, 401);
    assert.equal((await call(`/api/admin/seller-applications/${rejectApplicationId}/reject`, { method: "PATCH", token: applicant.token })).status, 403);
    assert.equal((await call(`/api/admin/seller-applications/${new ObjectId()}/reject`, { method: "PATCH", token: admin.token })).status, 404);
    assert.equal((await call("/api/admin/seller-applications/not-an-id/reject", { method: "PATCH", token: admin.token })).status, 404);
    const rejectedApplication = await call(`/api/admin/seller-applications/${rejectApplicationId}/reject`, { method: "PATCH", token: admin.token });
    assert.equal(rejectedApplication.status, 200, JSON.stringify(rejectedApplication.body));
    assert.equal(rejectedApplication.body.application.status, "rejected");
    assert.equal(rejectedApplication.body.application.userId, rejectApplicant.businessUser._id.toString());
    assert.equal(rejectedApplication.body.application.businessName, "Rejected Upgrade Shop");
    assert.equal(rejectedApplication.body.application.reviewedBy, admin.businessUser._id.toString());
    assert.ok(Number.isFinite(Date.parse(rejectedApplication.body.application.reviewedAt)));
    const rejectedRecord = await database.collection("sellerApplications").findOne({ _id: new ObjectId(rejectApplicationId) });
    assert.equal(rejectedRecord.status, "rejected");
    assert.equal(rejectedRecord.reviewedBy.toString(), admin.businessUser._id.toString());
    assert.ok(rejectedRecord.reviewedAt instanceof Date);
    const rejectUserAfter = await database.collection("users").findOne({ _id: rejectApplicant.businessUser._id });
    assert.deepEqual(rejectUserAfter, rejectUserBefore, "rejection leaves the applicant user document unchanged");
    assert.equal(rejectUserAfter.role, "user");
    assert.equal(rejectUserAfter.sellerStatus, undefined);
    const rejectionNotifications = await call("/api/notifications", { token: rejectApplicant.token });
    assert.equal(rejectionNotifications.status, 200);
    const rejectionNotice = rejectionNotifications.body.notifications.find((item) => item.type === "application-rejected" && item.id.includes(rejectApplicationId));
    assert.ok(rejectionNotice, "rejected applicant receives an application-rejected notification");
    assert.match(rejectionNotice.message, /Rejected Upgrade Shop/);
    assert.equal(rejectionNotice.link, "/dashboard/user/become-seller");
    const rejectedMe = await call("/api/seller-applications/me", { token: rejectApplicant.token });
    assert.equal(rejectedMe.body.application.status, "rejected");
    assert.equal((await call(`/api/admin/seller-applications/${rejectApplicationId}/reject`, { method: "PATCH", token: admin.token })).status, 409);
    const resubmitAfterRejection = await call("/api/seller-applications", {
      method: "POST",
      token: rejectApplicant.token,
      body: {
        businessName: "Resubmitted Shop",
        businessDescription: "Resubmission remains blocked pending clarification.",
        document: { contentType: "application/pdf", contentBase64: pdfBytes.toString("base64") },
      },
    });
    assert.equal(resubmitAfterRejection.status, 201, JSON.stringify(resubmitAfterRejection.body));
    assert.equal(resubmitAfterRejection.body.application.status, "pending");

    const invalidDocument = await call("/api/seller-applications", {
      method: "POST",
      token: directApplicantSeller.token,
      body: { businessName: "Direct Seller Shop", businessDescription: "Application document validation.", document: { contentType: "text/plain", contentBase64: "eA==" } },
    });
    assert.equal(invalidDocument.status, 400, "direct sellers may apply, but invalid identity documents are rejected");

    const userOrderId = new ObjectId();
    await database.collection("orders").insertOne({
      _id: userOrderId,
      buyerId: applicant.businessUser._id,
      sellerId: directSeller.businessUser._id,
      listingId: new ObjectId(),
      amount: 50,
      status: "confirmed",
      paymentStatus: "paid",
      createdAt: new Date(),
    });
    const adminUsers = await call(`/api/admin/users?q=${encodeURIComponent(applicant.email)}`, { token: admin.token });
    assert.equal(adminUsers.status, 200);
    assert.deepEqual(adminUsers.body.users.map((user) => user.id), [applicant.businessUser._id.toString()]);
    const userDetails = await call(`/api/admin/users/${applicant.businessUser._id}`, { token: admin.token });
    assert.equal(userDetails.status, 200);
    assert.equal(userDetails.body.orders[0].id, userOrderId.toString());

    const noAdminAccess = await call("/api/admin/users", { token: applicant.token });
    assert.equal(noAdminAccess.status, 403);

    const applicantBan = await call(`/api/admin/users/${applicant.businessUser._id}/ban`, {
      method: "PATCH", token: admin.token, body: { isBanned: true },
    });
    assert.equal(applicantBan.status, 200);
    assert.equal(applicantBan.body.user.isBanned, true);
    assert.equal((await call("/api/users/me", { token: applicant.token })).status, 403);
    const unban = await call(`/api/admin/users/${applicant.businessUser._id}/ban`, {
      method: "PATCH", token: admin.token, body: { isBanned: false },
    });
    assert.equal(unban.status, 200);
    assert.equal((await call("/api/users/me", { token: applicant.token })).status, 200);

    const approvedSellerId = new ObjectId();
    const rejectedSellerId = new ObjectId();
    await database.collection("users").insertMany([
      { _id: approvedSellerId, name: "Approved Seller Fixture", email: "approved-s4@example.test", profileImage: "", role: "seller", sellerStatus: "approved", isBanned: false, wishlist: [], createdAt: new Date(), updatedAt: new Date() },
      { _id: rejectedSellerId, name: "Rejected Seller Fixture", email: "rejected-s4@example.test", profileImage: "", role: "seller", sellerStatus: "rejected", isBanned: false, wishlist: [], createdAt: new Date(), updatedAt: new Date() },
    ]);
    for (const [status, expectedIds] of [
      ["pending", [directSeller.businessUser._id, directApplicantSeller.businessUser._id, listingSeller.businessUser._id, otherApprovedSeller.businessUser._id]],
      ["approved", [approvedSellerId]],
      ["rejected", [rejectedSellerId]],
    ]) {
      const response = await call(`/api/admin/sellers?status=${status}`, { token: admin.token });
      assert.equal(response.status, 200);
      assert.deepEqual(new Set(response.body.sellers.map((seller) => seller.id)), new Set(expectedIds.map((id) => id.toString())));
    }
    await database.collection("users").updateMany(
      { _id: { $in: [listingSeller.businessUser._id, otherApprovedSeller.businessUser._id] } },
      { $set: { role: "seller", sellerStatus: "approved" } },
    );

    const categoryCreate = await call("/api/admin/categories", {
      method: "POST", token: admin.token,
      body: { name: "S5 Category", description: "Category CRUD fixture", image: "https://example.test/category.png", isActive: true },
    });
    assert.equal(categoryCreate.status, 201, JSON.stringify(categoryCreate.body));
    const categoryId = categoryCreate.body.category.id;
    const allAdminCategories = await call("/api/admin/categories", { token: admin.token });
    assert.equal(allAdminCategories.body.categories.some((category) => category.id === categoryId), true);
    const categoryUpdate = await call(`/api/admin/categories/${categoryId}`, {
      method: "PATCH", token: admin.token,
      body: { name: "S5 Updated Category", description: "Updated", image: "https://example.test/updated.png", isActive: true },
    });
    assert.equal(categoryUpdate.status, 200);
    assert.equal(categoryUpdate.body.category.name, "S5 Updated Category");
    assert.equal((await call("/api/admin/categories", { token: applicant.token })).status, 403);

    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
    const listingPayload = (title) => ({
      title, description: "S5 integration listing fixture", categoryId, condition: "used",
      price: 20, location: "Test location", images: [{ contentType: "image/png", contentBase64: png.toString("base64") }],
    });
    assert.equal((await call("/api/listings", { method: "POST", body: listingPayload("Unauthenticated listing") })).status, 401);
    assert.equal((await call("/api/listings", { method: "POST", token: applicant.token, body: listingPayload("User listing") })).status, 403);
    assert.equal((await call("/api/listings", { method: "POST", token: directSeller.token, body: listingPayload("Pending seller listing") })).status, 403);
    assert.equal((await call("/api/listings/seller", { token: directSeller.token })).status, 403);
    assert.equal((await call("/api/listings/not-a-listing/seller", { token: directSeller.token })).status, 403);

    const directApprovePath = `/api/admin/sellers/${directSeller.businessUser._id}/approve`;
    assert.equal((await call(directApprovePath, { method: "PATCH" })).status, 401);
    assert.equal((await call(directApprovePath, { method: "PATCH", token: applicant.token })).status, 403);
    assert.equal((await call("/api/admin/sellers/not-an-id/approve", { method: "PATCH", token: admin.token })).status, 404);
    assert.equal((await call(`/api/admin/sellers/${new ObjectId()}/approve`, { method: "PATCH", token: admin.token })).status, 404);
    assert.equal((await call(`/api/admin/sellers/${applicant.businessUser._id}/approve`, { method: "PATCH", token: admin.token })).status, 404, "existing users are not promoted directly");
    assert.equal((await database.collection("users").findOne({ _id: applicant.businessUser._id })).role, "user");
    const approvedDirectSeller = await call(directApprovePath, { method: "PATCH", token: admin.token });
    assert.equal(approvedDirectSeller.status, 200, JSON.stringify(approvedDirectSeller.body));
    assert.equal(approvedDirectSeller.body.seller.id, directSeller.businessUser._id.toString());
    assert.equal(approvedDirectSeller.body.seller.role, "seller");
    assert.equal(approvedDirectSeller.body.seller.sellerStatus, "approved");
    const approvedDirectSellerRecord = await database.collection("users").findOne({ _id: directSeller.businessUser._id });
    assert.equal(approvedDirectSellerRecord.role, "seller");
    assert.equal(approvedDirectSellerRecord.sellerStatus, "approved");
    assert.equal(approvedDirectSellerRecord.identityVerificationStatus, "unverified", "direct account approval does not auto-verify identity");
    assert.equal(await database.collection("sellerApplications").countDocuments({ userId: directSeller.businessUser._id }), 0);
    assert.equal((await call(directApprovePath, { method: "PATCH", token: admin.token })).status, 409);
    assert.equal((await call("/api/dashboard/seller", { token: directSeller.token })).status, 200);
    assert.equal((await call("/api/listings/seller", { token: directSeller.token })).status, 200);

    const directApplication = await call("/api/seller-applications", {
      method: "POST", token: directApplicantSeller.token,
      body: {
        businessName: "Direct Seller Workshop",
        businessDescription: "Direct seller submits the documented application.",
        document: { contentType: "application/pdf", contentBase64: pdfBytes.toString("base64") },
      },
    });
    assert.equal(directApplication.status, 201, JSON.stringify(directApplication.body));
    const firstDirectApplicationId = directApplication.body.application.id;
    const rejectDirectApplication = await call(`/api/admin/seller-applications/${firstDirectApplicationId}/reject`, { method: "PATCH", token: admin.token });
    assert.equal(rejectDirectApplication.status, 200, JSON.stringify(rejectDirectApplication.body));
    const rejectedDirectSeller = await database.collection("users").findOne({ _id: directApplicantSeller.businessUser._id });
    assert.equal(rejectedDirectSeller.role, "seller", "rejection retains the direct seller role");
    assert.equal(rejectedDirectSeller.sellerStatus, "rejected");
    assert.equal((await call(`/api/admin/sellers/${directApplicantSeller.businessUser._id}/approve`, { method: "PATCH", token: admin.token })).status, 409);
    assert.equal((await call("/api/listings", { method: "POST", token: directApplicantSeller.token, body: listingPayload("Rejected seller listing") })).status, 403);
    const reapplication = await call("/api/seller-applications", {
      method: "POST", token: directApplicantSeller.token,
      body: {
        businessName: "Direct Seller Workshop",
        businessDescription: "Direct seller reapplication after rejection.",
        document: { contentType: "application/pdf", contentBase64: pdfBytes.toString("base64") },
      },
    });
    assert.equal(reapplication.status, 201, JSON.stringify(reapplication.body));
    const approvedDirectApplicationSeller = await call(`/api/admin/seller-applications/${reapplication.body.application.id}/approve`, { method: "PATCH", token: admin.token });
    assert.equal(approvedDirectApplicationSeller.status, 200, JSON.stringify(approvedDirectApplicationSeller.body));
    assert.equal(approvedDirectApplicationSeller.body.application.status, "approved");
    const approvedDirectApplicationRecord = await database.collection("users").findOne({ _id: directApplicantSeller.businessUser._id });
    assert.equal(approvedDirectApplicationRecord.role, "seller");
    assert.equal(approvedDirectApplicationRecord.sellerStatus, "approved");
    assert.equal(await database.collection("sellerApplications").countDocuments({ userId: directApplicantSeller.businessUser._id }), 2);
    assert.equal((await call(`/api/admin/sellers/${directApplicantSeller.businessUser._id}/approve`, { method: "PATCH", token: admin.token })).status, 409);

    const directWithApplicationSeller = await register("s4-direct-with-application", "Direct With Application", "seller");
    const pendingApplication = await call("/api/seller-applications", {
      method: "POST", token: directWithApplicationSeller.token,
      body: {
        businessName: "Direct Seller With Application",
        businessDescription: "A pending direct seller application resolved by direct account approval.",
        document: { contentType: "application/pdf", contentBase64: pdfBytes.toString("base64") },
      },
    });
    assert.equal(pendingApplication.status, 201, JSON.stringify(pendingApplication.body));
    const approveSellerWithApplication = await call(`/api/admin/sellers/${directWithApplicationSeller.businessUser._id}/approve`, { method: "PATCH", token: admin.token });
    assert.equal(approveSellerWithApplication.status, 200, JSON.stringify(approveSellerWithApplication.body));
    assert.equal(approveSellerWithApplication.body.seller.sellerStatus, "approved");
    const resolvedApplicationRecord = await database.collection("sellerApplications").findOne({ _id: new ObjectId(pendingApplication.body.application.id) });
    assert.equal(resolvedApplicationRecord.status, "approved", "direct seller approval resolves any pending application");
    assert.equal(resolvedApplicationRecord.reviewedBy.toString(), admin.businessUser._id.toString());
    assert.ok(resolvedApplicationRecord.reviewedAt instanceof Date);

    assert.equal((await call(`/api/admin/sellers/${directSeller.businessUser._id}/verification`, { method: "PATCH" })).status, 401);
    assert.equal((await call(`/api/admin/sellers/${directSeller.businessUser._id}/verification`, { method: "PATCH", token: applicant.token, body: { status: "verified" } })).status, 403);
    assert.equal((await call(`/api/admin/sellers/${directSeller.businessUser._id}/verification`, { method: "PATCH", token: admin.token, body: { status: "unverified" } })).status, 400);
    const identityVerified = await call(`/api/admin/sellers/${directSeller.businessUser._id}/verification`, {
      method: "PATCH", token: admin.token, body: { status: "verified" },
    });
    assert.equal(identityVerified.status, 200, JSON.stringify(identityVerified.body));
    assert.equal(identityVerified.body.seller.identityVerificationStatus, "verified");
    assert.equal((await database.collection("users").findOne({ _id: directSeller.businessUser._id })).identityVerificationStatus, "verified");
    const directSellerListing = await call("/api/listings", {
      method: "POST",
      token: directSeller.token,
      body: listingPayload("Approved direct seller listing"),
    });
    assert.equal(directSellerListing.status, 201, JSON.stringify(directSellerListing.body));
    assert.equal(directSellerListing.body.listing.status, "pending");
    const directSellerDelete = await call(`/api/listings/${directSellerListing.body.listing.id}`, { method: "DELETE", token: directSeller.token, parseJson: false });
    assert.equal(directSellerDelete.status, 204);
    assert.equal(await directSellerDelete.response.text(), "", "seller listing DELETE returns an empty 204 body");

    const createdListing = await call("/api/listings", { method: "POST", token: listingSeller.token, body: listingPayload("S5 pending listing") });
    assert.equal(createdListing.status, 201, JSON.stringify(createdListing.body));
    const listingId = createdListing.body.listing.id;
    assert.equal(createdListing.body.listing.status, "pending");
    assert.equal(createdListing.body.listing.views, 0);
    assert.equal((await call("/api/listings/seller", { token: listingSeller.token })).body.listings.length, 1);
    assert.equal((await call("/api/listings/seller", { token: otherApprovedSeller.token })).body.listings.length, 0);
    assert.equal((await call(`/api/listings/${listingId}/seller`, { token: otherApprovedSeller.token })).status, 404);
    assert.equal((await call(`/api/listings/${listingId}/seller`, { token: applicant.token })).status, 403);
    assert.equal((await call(`/api/listings/${listingId}`, {})).status, 404, "pending details are private");
    assert.equal((await call("/api/listings")).body.listings.some((listing) => listing.id === listingId), false);
    assert.equal((await call("/api/listings/featured")).body.listings.some((listing) => listing.id === listingId), false);

    const expensiveListing = await call("/api/listings", {
      method: "POST", token: listingSeller.token,
      body: { ...listingPayload("S5 pending expensive"), price: 55 },
    });
    assert.equal(expensiveListing.status, 201);
    const expensiveListingId = expensiveListing.body.listing.id;
    const adminListingFilter = await call("/api/admin/listings?q=S5%20pending&status=pending&sort=price-asc", { token: admin.token });
    assert.equal(adminListingFilter.status, 200);
    assert.deepEqual(adminListingFilter.body.listings.map((listing) => listing.id), [listingId, expensiveListingId]);
    assert.equal((await call("/api/admin/listings", { token: applicant.token })).status, 403);
    const editListing = await call(`/api/listings/${listingId}`, {
      method: "PATCH", token: listingSeller.token,
      body: { title: "S5 edited listing", description: "Edited description", categoryId, condition: "like-new", price: 25, location: "Updated location", images: [], existingImages: createdListing.body.listing.images },
    });
    assert.equal(editListing.status, 200, JSON.stringify(editListing.body));
    assert.equal(editListing.body.listing.status, "pending", "editing does not invent a moderation transition");

    const pendingCategoryDelete = await call(`/api/admin/categories/${categoryId}`, { method: "DELETE", token: admin.token });
    assert.equal(pendingCategoryDelete.status, 409, "referenced category cannot be deleted");
    const approvedListing = await call(`/api/admin/listings/${listingId}/decision`, { method: "PATCH", token: admin.token, body: { status: "approved" } });
    assert.equal(approvedListing.status, 200);
    assert.equal(approvedListing.body.listing.status, "approved");
    const approvedListingRecord = await database.collection("listings").findOne({ _id: new ObjectId(listingId) });
    assert.equal(approvedListingRecord.isFeatured, false, "approval does not automatically feature a listing");
    assert.equal((await call(`/api/listings/${listingId}`)).status, 200);
    assert.equal((await call("/api/listings?q=S5%20edited%20listing")).body.listings.some((listing) => listing.id === listingId), true, "approved listings appear in public browse/search");
    assert.equal((await call("/api/listings/featured")).body.listings.some((listing) => listing.id === listingId), false, "approved but unfeatured listings stay out of Featured Finds");
    const sellerListingsAfterApproval = await call("/api/listings/seller", { token: listingSeller.token });
    assert.equal(sellerListingsAfterApproval.status, 200);
    const sellerApprovedListing = sellerListingsAfterApproval.body.listings.find((listing) => listing.id === listingId);
    assert.equal(sellerApprovedListing?.status, "approved");
    assert.equal(sellerApprovedListing?.isFeatured, false);
    const sellerDashboardAfterApproval = await call("/api/dashboard/seller", { token: listingSeller.token });
    assert.equal(sellerDashboardAfterApproval.status, 200, JSON.stringify(sellerDashboardAfterApproval.body));
    assert.deepEqual(sellerDashboardAfterApproval.body.stats.listings, { total: 2, active: 1, approved: 1, pending: 1, sold: 0, rejected: 0 });
    assert.deepEqual(sellerDashboardAfterApproval.body.listingStatusDistribution, [
      { status: "approved", count: 1 },
      { status: "pending", count: 1 },
    ]);
    const activeAdminListings = await call("/api/admin/listings?status=active", { token: admin.token });
    assert.equal(activeAdminListings.status, 200);
    assert.equal(activeAdminListings.body.listings.some((listing) => listing.id === listingId), true, "admin active filter maps to approved/active listings");
    assert.equal(activeAdminListings.body.listings.some((listing) => listing.id === expensiveListingId), false, "pending listings are not returned by admin active filter");
    const publicImagePath = (await call(`/api/listings/${listingId}`)).body.listing.images[0];
    const publicImage = await call(publicImagePath, { parseJson: false });
    assert.equal(publicImage.status, 200);
    assert.equal((await call(`/api/admin/listings/${listingId}/featured`, { method: "PATCH", token: admin.token, body: { isFeatured: true } })).body.listing.isFeatured, true);
    assert.equal((await call("/api/listings/featured")).body.listings.some((listing) => listing.id === listingId), true);
    assert.equal((await call(`/api/admin/listings/${listingId}/featured`, { method: "PATCH", token: admin.token, body: { isFeatured: false } })).body.listing.isFeatured, false);
    assert.equal((await call("/api/listings/featured")).body.listings.some((listing) => listing.id === listingId), false, "unfeatured listings leave Featured Finds");

    const suspensionListing = await call("/api/listings", {
      method: "POST", token: otherApprovedSeller.token, body: listingPayload("Suspension preservation fixture"),
    });
    assert.equal(suspensionListing.status, 201);
    const suspensionListingId = suspensionListing.body.listing.id;
    assert.equal((await call(`/api/admin/listings/${suspensionListingId}/decision`, {
      method: "PATCH", token: admin.token, body: { status: "approved" },
    })).status, 200);
    const preSuspensionOrder = await call("/api/orders", {
      method: "POST", token: applicant.token,
      body: { listingId: suspensionListingId, shippingAddress: { name: "Buyer", phone: "0123456789", address: "Test", city: "Dhaka", postalCode: "1000", country: "Bangladesh" } },
    });
    assert.equal(preSuspensionOrder.status, 201, JSON.stringify(preSuspensionOrder.body));
    const suspended = await call(`/api/admin/sellers/${otherApprovedSeller.businessUser._id}/ban`, {
      method: "PATCH", token: admin.token, body: { isBanned: true },
    });
    assert.equal(suspended.status, 200);
    assert.equal(suspended.body.seller.isBanned, true);
    assert.equal((await call("/api/listings", { method: "POST", token: otherApprovedSeller.token, body: listingPayload("Suspended seller listing") })).status, 403);
    assert.equal((await call("/api/orders", {
      method: "POST", token: rejectApplicant.token,
      body: { listingId: suspensionListingId, shippingAddress: { name: "Buyer", phone: "0123456789", address: "Test", city: "Dhaka", postalCode: "1000", country: "Bangladesh" } },
    })).status, 404, "suspended sellers cannot make new sales");
    assert.ok(await database.collection("listings").findOne({ _id: new ObjectId(suspensionListingId) }), "suspension preserves existing listing records");
    assert.ok(await database.collection("orders").findOne({ _id: new ObjectId(preSuspensionOrder.body.order.id) }), "suspension preserves existing orders");

    const orderForEdit = new ObjectId();
    await database.collection("orders").insertOne({ _id: orderForEdit, listingId: new ObjectId(listingId), buyerId: applicant.businessUser._id, sellerId: listingSeller.businessUser._id, amount: 25, status: "confirmed", paymentStatus: "paid", createdAt: new Date() });
    const allowedConfirmedEdit = await call(`/api/listings/${listingId}`, {
      method: "PATCH", token: listingSeller.token,
      body: { description: "Description is editable with a confirmed order.", images: [{ contentType: "image/png", contentBase64: png.toString("base64") }], existingImages: editListing.body.listing.images },
    });
    assert.equal(allowedConfirmedEdit.status, 200, JSON.stringify(allowedConfirmedEdit.body));
    assert.equal(allowedConfirmedEdit.body.listing.description, "Description is editable with a confirmed order.");
    assert.equal(allowedConfirmedEdit.body.listing.images.length, editListing.body.listing.images.length + 1);
    for (const protectedField of [
      { price: 99 }, { quantity: 99 }, { sellerId: otherApprovedSeller.businessUser._id.toString() }, { status: "pending" },
    ]) {
      const protectedEdit = await call(`/api/listings/${listingId}`, {
        method: "PATCH", token: listingSeller.token, body: { categoryId, ...protectedField },
      });
      assert.equal(protectedEdit.status, 409, `confirmed-order ${Object.keys(protectedField)[0]} edits are rejected`);
    }
    assert.equal((await database.collection("listings").findOne({ _id: new ObjectId(listingId) })).title, "S5 edited listing");
    assert.equal((await database.collection("listings").findOne({ _id: new ObjectId(listingId) })).price, 25);
    assert.equal((await database.collection("orders").findOne({ _id: orderForEdit })).listingId.toString(), listingId);

    const rejectedListing = await call("/api/listings", { method: "POST", token: listingSeller.token, body: listingPayload("S5 rejected listing") });
    assert.equal(rejectedListing.status, 201);
    const rejectedListingId = rejectedListing.body.listing.id;
    assert.equal((await call(`/api/admin/listings/${rejectedListingId}/decision`, { method: "PATCH", token: admin.token, body: { status: "rejected" } })).status, 200);
    assert.equal((await call(`/api/listings/${rejectedListingId}`)).status, 404);
    assert.equal((await call(`/api/admin/listings/${rejectedListingId}/decision`, { method: "PATCH", token: admin.token, body: { status: "approved" } })).status, 409);

    const deleteListing = await call("/api/listings", { method: "POST", token: listingSeller.token, body: listingPayload("S5 delete listing") });
    const deleteId = new ObjectId(deleteListing.body.listing.id);
    const historicalOrderId = new ObjectId();
    await database.collection("orders").insertOne({ _id: historicalOrderId, listingId: deleteId, buyerId: applicant.businessUser._id, sellerId: listingSeller.businessUser._id, amount: 20, status: "delivered", paymentStatus: "paid", createdAt: new Date() });
    const deletedListing = await call(`/api/listings/${deleteId}`, { method: "DELETE", token: listingSeller.token, parseJson: false });
    assert.equal(deletedListing.status, 204);
    assert.equal(await deletedListing.response.text(), "", "listing DELETE returns an empty 204 body");
    assert.ok(await database.collection("orders").findOne({ _id: historicalOrderId }), "listing deletion leaves historical order record unchanged");
    assert.equal(await database.collection("listings").findOne({ _id: deleteId }), null);

    const adminDeletedListing = await call(`/api/admin/listings/${listingId}`, { method: "DELETE", token: admin.token, parseJson: false });
    assert.equal(adminDeletedListing.status, 204);
    assert.equal(await adminDeletedListing.response.text(), "", "admin listing DELETE returns an empty 204 body");
    assert.ok(await database.collection("orders").findOne({ _id: orderForEdit }), "admin removal leaves the confirmed order unchanged");
    assert.equal((await call(`/api/admin/listings/${expensiveListingId}`, { method: "DELETE", token: admin.token })).status, 204);
    assert.equal((await call(`/api/admin/listings/${rejectedListingId}`, { method: "DELETE", token: admin.token })).status, 204);
    await database.collection("orders").deleteOne({ _id: orderForEdit });
    await database.collection("orders").deleteOne({ _id: new ObjectId(preSuspensionOrder.body.order.id) });
    await database.collection("listings").deleteOne({ _id: new ObjectId(listingId) });
    await database.collection("listings").deleteOne({ _id: new ObjectId(suspensionListingId) });
    const adminDeletedCategory = await call(`/api/admin/categories/${categoryId}`, { method: "DELETE", token: admin.token, parseJson: false });
    assert.equal(adminDeletedCategory.status, 204);
    assert.equal(await adminDeletedCategory.response.text(), "", "admin category DELETE returns an empty 204 body");
    const categoriesAfterDelete = await call("/api/admin/categories", { token: admin.token });
    assert.equal(categoriesAfterDelete.body.categories.some((category) => category.id === categoryId), false);

    const sellerHistoryListingId = new ObjectId();
    const saleId = new ObjectId();
    await database.collection("listings").insertOne({
      _id: sellerHistoryListingId, sellerId: directSeller.businessUser._id, title: "Seller inventory fixture", price: 40,
      status: "approved", views: 4, createdAt: new Date(),
    });
    await database.collection("orders").insertOne({
      _id: saleId, sellerId: directSeller.businessUser._id, buyerId: applicant.businessUser._id,
      listingId: sellerHistoryListingId, amount: 40, status: "confirmed", paymentStatus: "paid", createdAt: new Date(),
    });
    const sellerDetails = await call(`/api/admin/sellers/${directSeller.businessUser._id}`, { token: admin.token });
    assert.equal(sellerDetails.status, 200);
    assert.equal(sellerDetails.body.listings[0].id, sellerHistoryListingId.toString());
    assert.equal(sellerDetails.body.sales[0].id, saleId.toString());

    const applications = await call("/api/admin/seller-applications?status=pending", { token: admin.token });
    assert.equal(applications.status, 200);
    assert.deepEqual(
      new Set(applications.body.applications.map((application) => application.id)),
      new Set([applicationId, resubmitAfterRejection.body.application.id]),
    );
    assert.equal(applications.body.applications.every((application) => application.documentAvailable), true);

    const applicantDocument = await call(`/api/seller-applications/${applicationId}/document`, { token: applicant.token, parseJson: false });
    assert.equal(applicantDocument.status, 200);
    assert.deepEqual(Buffer.from(await applicantDocument.response.arrayBuffer()), pdfBytes);
    const unauthorizedDocument = await call(`/api/seller-applications/${applicationId}/document`, { token: directSeller.token, parseJson: false });
    assert.equal(unauthorizedDocument.status, 403);
    const adminDocument = await call(`/api/seller-applications/${applicationId}/document`, { token: admin.token, parseJson: false });
    assert.equal(adminDocument.status, 200);

    const approved = await call(`/api/admin/seller-applications/${applicationId}/approve`, { method: "PATCH", token: admin.token });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    assert.equal(approved.body.application.status, "approved");
    const approvedBusinessUser = await database.collection("users").findOne({ _id: applicant.businessUser._id });
    assert.equal(approvedBusinessUser.role, "seller");
    assert.equal(approvedBusinessUser.sellerStatus, "approved");
    const approvedRecord = await database.collection("sellerApplications").findOne({ _id: new ObjectId(applicationId) });
    assert.equal(approvedRecord.status, "approved");
    assert.equal(approvedRecord.reviewedBy.toString(), admin.businessUser._id.toString());
    assert.ok(approvedRecord.reviewedAt instanceof Date);
    const approvedStatus = await call("/api/seller-applications/me", { token: applicant.token });
    assert.equal(approvedStatus.body.application.status, "approved");
    const approvedNotifications = await call("/api/notifications", { token: applicant.token });
    assert.equal(approvedNotifications.status, 200);
    const approvalNotice = approvedNotifications.body.notifications.find((item) => item.type === "application-approved" && item.id.includes(applicationId));
    assert.ok(approvalNotice, "approved applicant receives an application-approved notification");
    assert.equal(approvalNotice.link, "/dashboard/seller");
    const reapprove = await call(`/api/admin/seller-applications/${applicationId}/approve`, { method: "PATCH", token: admin.token });
    assert.equal(reapprove.status, 409);
    assert.equal((await call(`/api/admin/seller-applications/${applicationId}/reject`, { method: "PATCH", token: admin.token })).status, 409);
  } finally {
    cloudinary.restore();
    if (server) await new Promise((resolve) => server.close(resolve));
    if (closeMongo) await closeMongo();
    await mongo.db(databaseName).dropDatabase().catch(() => undefined);
    await mongo.close();
    await rm(documentDirectory, { recursive: true, force: true });
  }

  async function register(prefix, name, accountType) {
    const email = `${prefix}-${randomBytes(5).toString("hex")}@example.test`;
    const password = "GovernanceTest123";
    const jar = new CookieJar();
    const result = await call("/api/auth/sign-up/email", {
      method: "POST", jar,
      body: { name, email, password, image: "https://example.test/avatar.png", accountType },
    });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const tokenResult = await call("/api/auth/token", { jar });
    assert.equal(tokenResult.status, 200);
    const businessUser = await database.collection("users").findOne({ email });
    assert.ok(businessUser);
    return { email, businessUser, token: tokenResult.body.token };
  }

  async function call(path, { method = "GET", token, jar, body, parseJson = true } = {}) {
    const response = await fetch(`${origin}/${path.replace(/^\//, "")}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(jar?.header() ? { cookie: jar.header() } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    jar?.absorb(response.headers.getSetCookie?.() ?? []);
    return {
      status: response.status,
      body: parseJson ? await response.json().catch(() => null) : null,
      response,
    };
  }
});

class CookieJar {
  #cookies = new Map();

  header() { return [...this.#cookies].map(([name, value]) => `${name}=${value}`).join("; "); }

  absorb(setCookies) {
    for (const cookie of setCookies) {
      const [pair, ...attributes] = cookie.split(";");
      const separator = pair.indexOf("=");
      if (separator < 0) continue;
      const name = pair.slice(0, separator).trim();
      const value = pair.slice(separator + 1).trim();
      if (attributes.some((attribute) => /^\s*max-age=0\s*$/i.test(attribute))) this.#cookies.delete(name);
      else this.#cookies.set(name, value);
    }
  }
}
