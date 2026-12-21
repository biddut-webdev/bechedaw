import "dotenv/config";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MongoClient, ObjectId } from "mongodb";
import { ConnectionString } from "mongodb-connection-string-url";
import test from "node:test";

const configuredUri = process.env.MONGODB_URI;
const configuredSecret = process.env.BETTER_AUTH_SECRET;
const skipReason = !configuredUri
  ? "Set MONGODB_URI in server/.env to run listing image integration tests."
  : !configuredSecret || configuredSecret.length < 32
    ? "Set BETTER_AUTH_SECRET in server/.env to run listing image integration tests."
    : false;

test("local development listing images stay private until approval and resolve through the API proxy", {
  skip: skipReason,
  timeout: 180_000,
}, async () => {
  const databaseName = `bd_local_img_${randomBytes(8).toString("hex")}`;
  const connectionString = new ConnectionString(configuredUri);
  connectionString.pathname = `/${databaseName}`;
  const isolatedUri = connectionString.toString();
  const imageDirectory = await mkdtemp(join(tmpdir(), "bechedaw-listing-images-"));
  const mongo = new MongoClient(isolatedUri);
  const originalEnvironment = {
    LISTING_IMAGE_DIR: process.env.LISTING_IMAGE_DIR,
    CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
    CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY,
    CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET,
    CLOUDINARY_URL: process.env.CLOUDINARY_URL,
  };
  let server;
  let closeMongo;
  let database;
  let origin;
  let port;

  try {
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
    process.env.LISTING_IMAGE_DIR = imageDirectory;
    delete process.env.CLOUDINARY_CLOUD_NAME;
    delete process.env.CLOUDINARY_API_KEY;
    delete process.env.CLOUDINARY_API_SECRET;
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

    const seller = await register("local-seller", "Local Seller", "seller");
    const buyer = await register("local-buyer", "Local Buyer", "buyer");
    const admin = await register("local-admin", "Local Admin", "buyer");
    await database.collection("users").updateOne({ _id: admin.user._id }, { $set: { role: "admin" } });
    assert.equal((await call(`/api/admin/sellers/${seller.user._id}/approve`, { method: "PATCH", token: admin.token })).status, 200);

    const categoryId = new ObjectId();
    await database.collection("categories").insertOne({
      _id: categoryId,
      name: "Local Image Category",
      description: "Local listing image coverage",
      image: "https://example.test/category.png",
      isActive: true,
      createdAt: new Date(),
    });

    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2, 3, 4, 5]);
    const secondPng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 9, 8, 7, 6, 5, 4]);
    const thirdPng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 3, 2, 1, 0, 7, 7]);
    const uploadedImage = (bytes) => ({ contentType: "image/png", contentBase64: bytes.toString("base64") });
    const listingBody = (title, images = [uploadedImage(png)]) => ({
      title,
      description: "Local listing image integration fixture",
      categoryId: categoryId.toString(),
      condition: "used",
      price: 25,
      location: "Dhaka",
      images,
    });

    assert.equal((await call("/api/listings", { method: "POST", body: listingBody("Unauthenticated local listing") })).status, 401);
    assert.equal((await call("/api/listings", { method: "POST", token: buyer.token, body: listingBody("Buyer local listing") })).status, 403);

    const created = await call("/api/listings", { method: "POST", token: seller.token, body: listingBody("Local private listing") });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const listingId = created.body.listing.id;
    assert.equal(created.body.listing.images.length, 1);
    const pendingImagePath = created.body.listing.images[0];
    assert.match(pendingImagePath, /^\/api\/listings\/images\/[0-9a-f-]{36}\.png$/);
    const reference = pendingImagePath.split("/").pop();
    assert.deepEqual(await readFile(join(imageDirectory, reference)), png);
    if (process.platform !== "win32") assert.equal((await stat(join(imageDirectory, reference))).mode & 0o777, 0o600);

    const sellerListings = await call("/api/listings/seller", { token: seller.token });
    assert.equal(sellerListings.status, 200);
    assert.equal(sellerListings.body.listings[0].images[0], pendingImagePath);
    const sellerListing = await call(`/api/listings/${listingId}/seller`, { token: seller.token });
    assert.equal(sellerListing.status, 200);
    assert.equal(sellerListing.body.listing.images[0], pendingImagePath);

    assert.equal((await call(pendingImagePath, { parseJson: false })).status, 404, "pending listing images stay private");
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

    const missingReference = "00000000-0000-4000-8000-000000000000.png";
    const invalidFixtureId = new ObjectId();
    await database.collection("listings").insertOne({
      _id: invalidFixtureId,
      title: "Invalid image values are filtered",
      description: "Fixture",
      images: [null, 42, "../secret.png", "https://example.test/legacy.jpg", missingReference, reference],
      price: 10,
      categoryId,
      condition: "used",
      location: "Dhaka",
      sellerId: seller.user._id,
      status: "approved",
      isFeatured: false,
      views: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const mapped = await call(`/api/listings/${invalidFixtureId}`);
    assert.equal(mapped.status, 200);
    assert.deepEqual(mapped.body.listing.images, [
      "https://example.test/legacy.jpg",
      `/api/listings/images/${missingReference}`,
      pendingImagePath,
    ]);
    assert.equal((await call(`/api/listings/images/${missingReference}`, { parseJson: false })).status, 404);

    const added = await call(`/api/listings/${listingId}`, {
      method: "PATCH",
      token: seller.token,
      body: {
        description: "Local listing with retained and added images",
        existingImages: [pendingImagePath],
        images: [uploadedImage(secondPng)],
      },
    });
    assert.equal(added.status, 200, JSON.stringify(added.body));
    assert.equal(added.body.listing.images.length, 2);
    assert.equal(added.body.listing.images[0], pendingImagePath);
    assert.match(added.body.listing.images[1], /^\/api\/listings\/images\/[0-9a-f-]{36}\.png$/);
    assert.notEqual(added.body.listing.images[1], pendingImagePath);
    assert.deepEqual(await readFile(join(imageDirectory, added.body.listing.images[1].split("/").pop())), secondPng);
    assert.equal((await call(added.body.listing.images[1], { parseJson: false })).status, 200);

    const replaced = await call(`/api/listings/${listingId}`, {
      method: "PATCH",
      token: seller.token,
      body: {
        description: "Local listing with a replacement image",
        existingImages: [],
        images: [uploadedImage(thirdPng)],
      },
    });
    assert.equal(replaced.status, 200, JSON.stringify(replaced.body));
    assert.equal(replaced.body.listing.images.length, 1);
    const replacementPath = replaced.body.listing.images[0];
    assert.notEqual(replacementPath, pendingImagePath);
    assert.deepEqual(await readFile(join(imageDirectory, replacementPath.split("/").pop())), thirdPng);
    assert.equal((await call(pendingImagePath, { parseJson: false })).status, 404, "removed local images are no longer served");
    await assert.rejects(readFile(join(imageDirectory, reference)), (error) => error.code === "ENOENT");
    await assert.rejects(readFile(join(imageDirectory, added.body.listing.images[1].split("/").pop())), (error) => error.code === "ENOENT");

    assert.equal((await call(`/api/listings/${listingId}`, { method: "DELETE", token: seller.token })).status, 204);
    assert.equal((await call(replacementPath, { parseJson: false })).status, 404);
    await assert.rejects(readFile(join(imageDirectory, replacementPath.split("/").pop())), (error) => error.code === "ENOENT");
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (closeMongo) await closeMongo();
    await mongo.db(databaseName).dropDatabase().catch(() => undefined);
    await mongo.close();
    await rm(imageDirectory, { recursive: true, force: true });
    for (const [name, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }

  async function register(prefix, name, accountType) {
    const email = `${prefix}-${randomBytes(5).toString("hex")}@example.test`;
    const jar = new CookieJar();
    const result = await call("/api/auth/sign-up/email", {
      method: "POST", jar,
      body: { name, email, password: "LocalImageTest123", image: "https://example.test/avatar.png", accountType },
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
