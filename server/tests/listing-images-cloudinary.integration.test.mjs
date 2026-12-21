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
  ? "Set MONGODB_URI in server/.env to run listing image integration tests."
  : !configuredSecret || configuredSecret.length < 32
    ? "Set BETTER_AUTH_SECRET in server/.env to run listing image integration tests."
    : false;

test("listing images are validated, stored privately in Cloudinary, and served only through approved listings", {
  skip: skipReason,
  timeout: 180_000,
}, async () => {
  const databaseName = `bd_cloudinary_${randomBytes(8).toString("hex")}`;
  const connectionString = new ConnectionString(configuredUri);
  connectionString.pathname = `/${databaseName}`;
  const isolatedUri = connectionString.toString();
  const cloudinary = createMockCloudinary();
  const localImageDirectory = await mkdtemp(join(tmpdir(), "bechedaw-cloudinary-local-fallback-"));
  const mongo = new MongoClient(isolatedUri);
  let server;
  let closeMongo;
  let database;
  let origin;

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
    const port = probeAddress.port;
    await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));

    process.env.MONGODB_URI = isolatedUri;
    process.env.BETTER_AUTH_URL = `http://127.0.0.1:${port}`;
    process.env.CLIENT_ORIGIN = "http://localhost:3000";
    process.env.CLOUDINARY_CLOUD_NAME = cloudinary.cloudName;
    process.env.CLOUDINARY_API_KEY = cloudinary.apiKey;
    process.env.CLOUDINARY_API_SECRET = cloudinary.apiSecret;
    delete process.env.CLOUDINARY_URL;
    process.env.LISTING_IMAGE_DIR = localImageDirectory;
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

    const seller = await register("cloud-seller", "Cloud Seller", "seller");
    const buyer = await register("cloud-buyer", "Cloud Buyer", "buyer");
    const admin = await register("cloud-admin", "Cloud Admin", "buyer");
    await database.collection("users").updateOne({ _id: admin.user._id }, { $set: { role: "admin" } });
    assert.equal((await call(`/api/admin/sellers/${seller.user._id}/approve`, { method: "PATCH", token: admin.token })).status, 200);

    const categoryId = new ObjectId();
    await database.collection("categories").insertOne({
      _id: categoryId,
      name: "Image Test Category",
      description: "Cloudinary listing image coverage",
      image: "https://example.test/category.png",
      isActive: true,
      createdAt: new Date(),
    });

    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2, 3, 4, 5]);
    const jpeg = Buffer.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1]);
    const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.from([4, 0, 0, 0]), Buffer.from("WEBP"), Buffer.from([1, 2, 3, 4])]);
    const uploadedImage = (contentType, bytes) => ({ contentType, contentBase64: bytes.toString("base64") });
    const listingBody = (title, images = [uploadedImage("image/png", png)]) => ({
      title,
      description: "Cloudinary listing image integration fixture",
      categoryId: categoryId.toString(),
      condition: "used",
      price: 25,
      location: "Dhaka",
      images,
    });

    assert.equal((await call("/api/listings", { method: "POST", body: listingBody("Unauthenticated image listing") })).status, 401);
    assert.equal((await call("/api/listings", { method: "POST", token: buyer.token, body: listingBody("Buyer image listing") })).status, 403);
    assert.equal(cloudinary.uploads.length, 0, "unauthorized requests must not reach Cloudinary");

    for (const [label, body, pattern] of [
      ["invalid base64", listingBody("Invalid base64", [uploadedImage("image/png", png), { contentType: "image/png", contentBase64: "not-valid-base64!!!" }]), /invalid/i],
      ["mismatched signature", listingBody("Mismatched signature", [{ contentType: "image/jpeg", contentBase64: png.toString("base64") }]), /does not match/i],
      ["unsupported type", listingBody("Unsupported image type", [{ contentType: "text/plain", contentBase64: png.toString("base64") }]), /JPEG, PNG, or WebP/i],
    ]) {
      const response = await call("/api/listings", { method: "POST", token: seller.token, body });
      assert.equal(response.status, 400, `${label}: ${JSON.stringify(response.body)}`);
      assert.match(response.body.error, pattern, label);
    }
    assert.equal(cloudinary.uploads.length, 0, "invalid uploads must be rejected before calling Cloudinary");

    cloudinary.failUploadOnCall(1);
    const { result: failedUpload, entries: failedUploadLogs } = await captureConsoleErrors(() => call("/api/listings", {
      method: "POST", token: seller.token, body: listingBody("Failed Cloudinary upload"),
    }));
    assert.equal(failedUpload.status, 502, JSON.stringify(failedUpload.body));
    assert.match(failedUpload.body.error, /could not be uploaded/i);
    assert.equal(JSON.stringify(failedUpload.body).includes(cloudinary.apiSecret), false, "upstream errors must not leak credentials");
    assert.equal(cloudinary.uploads.length, 1);
    assert.equal(cloudinary.uploads[0].signatureValid, true);
    assert.equal(cloudinary.uploads[0].type, "private");
    assert.equal(failedUploadLogs.length, 1, "failed uploads emit one structured server-side log");
    const failedUploadLogText = failedUploadLogs[0];
    for (const sensitive of [cloudinary.apiKey, cloudinary.apiSecret, "signature", png.toString("base64"), "res.cloudinary.com"]) {
      assert.equal(failedUploadLogText.includes(sensitive), false, `upload failure log must not include ${sensitive}`);
    }
    const failedUploadLog = JSON.parse(failedUploadLogText);
    assert.equal(failedUploadLog.event, "cloudinary_listing_image_upload_failed");
    assert.equal(failedUploadLog.operation, "upload");
    assert.equal(failedUploadLog.errorName, "MockCloudinaryError");
    assert.equal(failedUploadLog.httpStatus, 500);
    assert.equal(failedUploadLog.cloudinaryErrorMessage, "Mock Cloudinary upload failure");
    assert.deepEqual(failedUploadLog.request, {
      method: "POST",
      endpoint: "image/upload",
      cloudName: cloudinary.cloudName,
      publicId: cloudinary.uploads[0].publicId,
      resourceType: "image",
      deliveryType: "private",
      format: "png",
      contentType: "image/png",
      bytes: png.length,
    });
    assert.ok(Number.isInteger(failedUploadLog.durationMs) && failedUploadLog.durationMs >= 0);
    assert.equal(await database.collection("listings").countDocuments({ title: "Failed Cloudinary upload" }), 0);

    cloudinary.failUploadOnCall(cloudinary.uploads.length + 2, { status: 503, error: { name: "ServiceUnavailable", message: "Mock Cloudinary second image failure" } });
    const { result: failedSecondImage, entries: failedSecondImageLogs } = await captureConsoleErrors(() => call("/api/listings", {
      method: "POST",
      token: seller.token,
      body: listingBody("Partially uploaded listing", [uploadedImage("image/png", png), uploadedImage("image/webp", webp)]),
    }));
    assert.equal(failedSecondImage.status, 502, JSON.stringify(failedSecondImage.body));
    assert.equal(failedSecondImageLogs.length, 1, "a failed second image logs only that failed upload");
    const failedSecondImageLog = JSON.parse(failedSecondImageLogs[0]);
    assert.equal(failedSecondImageLog.errorName, "ServiceUnavailable");
    assert.equal(failedSecondImageLog.httpStatus, 503);
    assert.equal(failedSecondImageLog.cloudinaryErrorMessage, "Mock Cloudinary second image failure");
    assert.equal(failedSecondImageLog.request.contentType, "image/webp");
    assert.equal(failedSecondImageLog.request.bytes, webp.length);
    assert.equal(cloudinary.uploads.length, 3);
    const firstPartialPublicId = cloudinary.uploads[1].publicId;
    assert.equal(cloudinary.assets.has(firstPartialPublicId), false, "previously uploaded images are removed when a later upload fails");
    assert.equal(cloudinary.destroys.length, 1);
    assert.equal(cloudinary.destroys[0].publicId, firstPartialPublicId);
    assert.equal(cloudinary.destroys[0].type, "private");
    assert.equal(cloudinary.destroys[0].signatureValid, true);
    assert.equal(await database.collection("listings").countDocuments({ title: "Partially uploaded listing" }), 0);

    const uploadsBeforeCreate = cloudinary.uploads.length;
    const created = await call("/api/listings", {
      method: "POST",
      token: seller.token,
      body: listingBody("Private Cloudinary listing", [
        uploadedImage("image/png", png),
        uploadedImage("image/webp", webp),
      ]),
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const listingId = created.body.listing.id;
    assert.equal(created.body.listing.images.length, 2);
    const createUploads = cloudinary.uploads.slice(uploadsBeforeCreate);
    assert.equal(createUploads.length, 2);
    for (const [index, upload] of createUploads.entries()) {
      assert.equal(upload.signatureValid, true);
      assert.equal(upload.apiKey, cloudinary.apiKey);
      assert.equal(upload.type, "private", "Cloudinary uploads must not be public");
      assert.match(upload.publicId, /^bechedaw\/listing-images\/[0-9a-f-]{36}$/);
      assert.equal(upload.fields.unique_filename, "false");
      assert.equal(upload.fields.overwrite, "false");
      assert.deepEqual(upload.bytes, index === 0 ? png : webp);
      assert.ok(cloudinary.assets.has(upload.publicId));
      assert.equal(cloudinary.assets.get(upload.publicId).type, "private");
    }
    for (const imagePath of created.body.listing.images) {
      assert.match(imagePath, /^\/api\/listings\/images\/[0-9a-f-]{36}\.(png|webp)$/);
      assert.equal(imagePath.includes("cloudinary"), false);
    }
    const storedListing = await database.collection("listings").findOne({ _id: new ObjectId(listingId) });
    assert.deepEqual(
      storedListing.images,
      createUploads.map((upload) => `${upload.publicId.split("/").pop()}.${cloudinary.assets.get(upload.publicId).format}`),
    );
    for (const image of storedListing.images) {
      assert.equal(typeof image, "string");
      assert.equal(image.includes("res.cloudinary.com"), false);
      assert.equal(image.includes("base64"), false);
    }

    const pendingImagePath = created.body.listing.images[0];
    assert.equal((await call(pendingImagePath, { parseJson: false })).status, 404, "pending listing images stay private");
    assert.equal(cloudinary.downloads.length, 0, "unapproved listing images must not trigger Cloudinary downloads");
    assert.equal((await call("/api/listings/images/not-a-valid-reference.png", { parseJson: false })).status, 404);

    assert.equal((await call(`/api/admin/listings/${listingId}/decision`, {
      method: "PATCH", token: admin.token, body: { status: "approved" },
    })).status, 200);

    const approvedImage = await call(pendingImagePath, { parseJson: false });
    assert.equal(approvedImage.status, 200);
    assert.deepEqual(Buffer.from(await approvedImage.response.arrayBuffer()), png);
    assert.equal(approvedImage.response.headers.get("content-type"), "image/png");
    assert.equal(approvedImage.response.headers.get("x-content-type-options"), "nosniff");
    assert.match(approvedImage.response.headers.get("cache-control") ?? "", /public/);
    assert.equal(cloudinary.downloads.length, 1);
    assert.equal(cloudinary.downloads[0].signatureValid, true);
    assert.equal(cloudinary.downloads[0].params.type, "private");
    assert.equal(cloudinary.downloads[0].params.public_id, createUploads[0].publicId);
    assert.equal(cloudinary.downloads[0].apiKey, cloudinary.apiKey);

    const webpImage = await call(created.body.listing.images[1], { parseJson: false });
    assert.equal(webpImage.status, 200);
    assert.deepEqual(Buffer.from(await webpImage.response.arrayBuffer()), webp);
    assert.equal(webpImage.response.headers.get("content-type"), "image/webp");

    const originalEnv = {
      cloudName: process.env.CLOUDINARY_CLOUD_NAME,
      apiKey: process.env.CLOUDINARY_API_KEY,
      apiSecret: process.env.CLOUDINARY_API_SECRET,
    };
    delete process.env.CLOUDINARY_CLOUD_NAME;
    delete process.env.CLOUDINARY_API_KEY;
    delete process.env.CLOUDINARY_API_SECRET;
    const uploadsBeforeUnconfigured = cloudinary.uploads.length;
    const unconfiguredUpload = await call("/api/listings", { method: "POST", token: seller.token, body: listingBody("Unconfigured storage listing") });
    assert.equal(unconfiguredUpload.status, 201, JSON.stringify(unconfiguredUpload.body));
    assert.equal(cloudinary.uploads.length, uploadsBeforeUnconfigured, "local fallback uploads must not call Cloudinary");
    assert.deepEqual(
      await readFile(join(localImageDirectory, unconfiguredUpload.body.listing.images[0].split("/").pop())),
      png,
    );
    const downloadsBeforeUnconfigured = cloudinary.downloads.length;
    const unconfiguredRead = await call(created.body.listing.images[0], { parseJson: false });
    assert.equal(unconfiguredRead.status, 404, "Cloudinary-only image is unavailable from the local fallback");
    assert.equal(cloudinary.downloads.length, downloadsBeforeUnconfigured);
    process.env.CLOUDINARY_URL = `cloudinary://${encodeURIComponent(originalEnv.apiKey)}:${encodeURIComponent(originalEnv.apiSecret)}@${originalEnv.cloudName}`;
    const urlConfiguredRead = await call(created.body.listing.images[0], { parseJson: false });
    assert.equal(urlConfiguredRead.status, 200);
    assert.deepEqual(Buffer.from(await urlConfiguredRead.response.arrayBuffer()), png);
    delete process.env.CLOUDINARY_URL;
    process.env.CLOUDINARY_CLOUD_NAME = originalEnv.cloudName;
    process.env.CLOUDINARY_API_KEY = originalEnv.apiKey;
    process.env.CLOUDINARY_API_SECRET = originalEnv.apiSecret;

    const destroysBeforeEdit = cloudinary.destroys.length;
    const uploadsBeforeEdit = cloudinary.uploads.length;
    const removedPath = created.body.listing.images[1];
    const removedPublicId = createUploads[1].publicId;
    const edited = await call(`/api/listings/${listingId}`, {
      method: "PATCH",
      token: seller.token,
      body: {
        description: "Edited listing retains one image and adds another",
        existingImages: [created.body.listing.images[0]],
        images: [uploadedImage("image/jpeg", jpeg)],
      },
    });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    assert.equal(edited.body.listing.images.length, 2);
    assert.equal(edited.body.listing.images[0], pendingImagePath);
    const addedPath = edited.body.listing.images[1];
    assert.notEqual(addedPath, removedPath);
    assert.equal(cloudinary.uploads.length, uploadsBeforeEdit + 1);
    assert.equal(cloudinary.uploads.at(-1).signatureValid, true);
    assert.equal(cloudinary.uploads.at(-1).type, "private");
    assert.deepEqual(cloudinary.uploads.at(-1).bytes, jpeg);
    assert.equal(cloudinary.destroys.length, destroysBeforeEdit + 1);
    assert.equal(cloudinary.destroys.at(-1).publicId, removedPublicId);
    assert.equal(cloudinary.destroys.at(-1).type, "private");
    assert.equal(cloudinary.destroys.at(-1).signatureValid, true);
    assert.equal(cloudinary.assets.has(removedPublicId), false);
    assert.equal((await call(removedPath, { parseJson: false })).status, 404, "removed images are no longer served");
    const addedImage = await call(addedPath, { parseJson: false });
    assert.equal(addedImage.status, 200);
    assert.deepEqual(Buffer.from(await addedImage.response.arrayBuffer()), jpeg);
    assert.equal(addedImage.response.headers.get("content-type"), "image/jpeg");

    const retainsBeforeDelete = cloudinary.destroys.length;
    const deleted = await call(`/api/listings/${listingId}`, { method: "DELETE", token: seller.token });
    assert.equal(deleted.status, 204);
    assert.equal(cloudinary.destroys.length, retainsBeforeDelete + 2, "deleting a listing removes its Cloudinary images");
    const deletedPaths = [pendingImagePath, addedPath];
    const deletedPublicIds = [createUploads[0].publicId, cloudinary.uploads.at(-1).publicId];
    for (const publicId of deletedPublicIds) assert.equal(cloudinary.assets.has(publicId), false);
    for (const imagePath of deletedPaths) {
      assert.equal((await call(imagePath, { parseJson: false })).status, 404);
    }
    assert.equal(await database.collection("listings").countDocuments({ _id: new ObjectId(listingId) }), 0);
  } finally {
    cloudinary.restore();
    if (server) await new Promise((resolve) => server.close(resolve));
    if (closeMongo) await closeMongo();
    await mongo.db(databaseName).dropDatabase().catch(() => undefined);
    await mongo.close();
    await rm(localImageDirectory, { recursive: true, force: true });
  }

  async function register(prefix, name, accountType) {
    const email = `${prefix}-${randomBytes(5).toString("hex")}@example.test`;
    const jar = new CookieJar();
    const result = await call("/api/auth/sign-up/email", {
      method: "POST", jar,
      body: { name, email, password: "CloudinaryTest123", image: "https://example.test/avatar.png", accountType },
    });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const tokenResult = await call("/api/auth/token", { jar });
    assert.equal(tokenResult.status, 200);
    const user = await mongo.db(databaseName).collection("users").findOne({ email });
    assert.ok(user);
    return { email, user, token: tokenResult.body.token };
  }

  async function call(path, { method = "GET", token, jar, body, parseJson = true } = {}) {
    const response = await fetch(`${origin}/${path.replace(/^\//, "")}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(jar?.header() ? { cookie: jar.header() } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    jar?.absorb(response.headers.getSetCookie?.() ?? []);
    return {
      status: response.status,
      body: parseJson ? await response.json().catch(() => null) : null,
      response,
    };
  }
});

async function captureConsoleErrors(callback) {
  const entries = [];
  const originalConsoleError = console.error;
  console.error = (...args) => { entries.push(args.map(String).join(" ")); };
  try {
    return { result: await callback(), entries };
  } finally {
    console.error = originalConsoleError;
  }
}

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
