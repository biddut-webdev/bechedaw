import "dotenv/config";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { MongoClient, ObjectId } from "mongodb";
import { ConnectionString } from "mongodb-connection-string-url";
import test from "node:test";

const configuredUri = process.env.MONGODB_URI;
const configuredSecret = process.env.BETTER_AUTH_SECRET;
const skipReason = !configuredUri
  ? "Set MONGODB_URI in server/.env to run wishlist integration tests."
  : !configuredSecret || configuredSecret.length < 32
    ? "Set BETTER_AUTH_SECRET in server/.env to run wishlist integration tests."
    : false;

test("buyer wishlist persistence, authorization, duplicates, and count synchronization", {
  skip: skipReason,
  timeout: 120_000,
}, async () => {
  const databaseName = `bd_wishlist_${randomBytes(8).toString("hex")}`;
  const connectionString = new ConnectionString(configuredUri);
  connectionString.pathname = `/${databaseName}`;
  const isolatedUri = connectionString.toString();
  const mongo = new MongoClient(isolatedUri);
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
    const address = probe.address();
    assert.ok(address && typeof address !== "string");
    port = address.port;
    await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));

    process.env.MONGODB_URI = isolatedUri;
    process.env.BETTER_AUTH_URL = `http://127.0.0.1:${port}`;
    process.env.CLIENT_ORIGIN = "http://127.0.0.1:3000";
    process.env.NODE_ENV = "test";

    const [{ app }, mongodbConfig] = await Promise.all([
      import("../dist/app.js"),
      import("../dist/config/mongodb.js"),
    ]);
    closeMongo = mongodbConfig.closeMongo;
    await mongodbConfig.connectMongo();

    server = app.listen(port, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    origin = `http://127.0.0.1:${port}`;

    const buyer = await register("wl-buyer", "WL Buyer", "buyer");
    const otherBuyer = await register("wl-other-buyer", "WL Other Buyer", "buyer");
    const seller = await register("wl-seller", "WL Seller", "seller");
    const admin = await register("wl-admin", "WL Admin", "buyer");
    await database.collection("users").updateOne(
      { _id: seller.user._id },
      { $set: { role: "seller", sellerStatus: "approved" } },
    );
    await database.collection("users").updateOne({ _id: admin.user._id }, { $set: { role: "admin" } });

    const activeCategoryId = new ObjectId();
    const inactiveCategoryId = new ObjectId();
    await database.collection("categories").insertMany([
      { _id: activeCategoryId, name: "Wishlist Active Category", description: "", image: "", isActive: true, createdAt: new Date() },
      { _id: inactiveCategoryId, name: "Wishlist Inactive Category", description: "", image: "", isActive: false, createdAt: new Date() },
    ]);

    const listingIds = {
      first: new ObjectId(),
      second: new ObjectId(),
      inactiveCategory: new ObjectId(),
      pending: new ObjectId(),
      rejected: new ObjectId(),
      activeStatus: new ObjectId(),
    };
    const baseListing = (id, title, status, categoryId, createdAt) => ({
      _id: id,
      title,
      description: `${title} description`,
      price: 120,
      categoryId,
      condition: "used",
      location: "Dhaka",
      images: [],
      sellerId: seller.user._id,
      status,
      isFeatured: false,
      views: 0,
      createdAt,
      updatedAt: createdAt,
    });
    await database.collection("listings").insertMany([
      baseListing(listingIds.first, "Wishlist First Camera", "approved", activeCategoryId, new Date("2026-01-01T00:00:00Z")),
      baseListing(listingIds.second, "Wishlist Second Lamp", "approved", activeCategoryId, new Date("2026-01-02T00:00:00Z")),
      baseListing(listingIds.inactiveCategory, "Wishlist Hidden Category", "approved", inactiveCategoryId, new Date("2026-01-03T00:00:00Z")),
      baseListing(listingIds.pending, "Wishlist Pending Item", "pending", activeCategoryId, new Date("2026-01-04T00:00:00Z")),
      baseListing(listingIds.rejected, "Wishlist Rejected Item", "rejected", activeCategoryId, new Date("2026-01-05T00:00:00Z")),
      baseListing(listingIds.activeStatus, "Wishlist Active Status Item", "active", activeCategoryId, new Date("2026-01-06T00:00:00Z")),
    ]);

    // Authentication and role boundaries for all wishlist actions.
    for (const [method, path] of [
      ["GET", "/api/users/me/wishlist"],
      ["POST", "/api/users/me/wishlist"],
      ["DELETE", `/api/users/me/wishlist/${listingIds.first}`],
    ]) {
      assert.equal((await call(path, { method })).status, 401, `${method} without auth is rejected`);
      const body = method === "POST" ? { listingId: listingIds.first.toString() } : undefined;
      assert.equal((await call(path, { method, token: admin.token, body })).status, 403, `${method} for admin is rejected`);
    }

    // Input and listing-availability validation.
    for (const body of [{}, { listingId: "not-an-object-id" }, { listingId: 42 }]) {
      assert.equal((await call("/api/users/me/wishlist", { method: "POST", token: buyer.token, body })).status, 400, JSON.stringify(body));
    }
    for (const listingId of [new ObjectId(), listingIds.inactiveCategory, listingIds.pending, listingIds.rejected, listingIds.activeStatus]) {
      const result = await call("/api/users/me/wishlist", { method: "POST", token: buyer.token, body: { listingId: listingId.toString() } });
      assert.equal(result.status, 404, `unavailable listing ${listingId} cannot be saved`);
    }
    assert.equal((await call("/api/users/me/wishlist/not-an-object-id", { method: "DELETE", token: buyer.token })).status, 400);

    // Add, duplicate add, and per-user isolation.
    const firstAdd = await call("/api/users/me/wishlist", { method: "POST", token: buyer.token, body: { listingId: listingIds.first.toString() } });
    assert.equal(firstAdd.status, 201, JSON.stringify(firstAdd.body));
    assert.deepEqual(firstAdd.body, { saved: true, alreadySaved: false, listingId: listingIds.first.toString(), wishlistCount: 1 });
    const storedAfterFirst = await database.collection("users").findOne({ _id: buyer.user._id });
    assert.equal(storedAfterFirst.wishlist.length, 1);
    assert.ok(storedAfterFirst.wishlist[0] instanceof ObjectId);
    assert.equal(storedAfterFirst.wishlist[0].toString(), listingIds.first.toString());

    const duplicateAdd = await call("/api/users/me/wishlist", { method: "POST", token: buyer.token, body: { listingId: listingIds.first.toString() } });
    assert.equal(duplicateAdd.status, 200, JSON.stringify(duplicateAdd.body));
    assert.deepEqual(duplicateAdd.body, { saved: true, alreadySaved: true, listingId: listingIds.first.toString(), wishlistCount: 1 });
    assert.equal((await database.collection("users").findOne({ _id: buyer.user._id })).wishlist.length, 1, "duplicate adds do not duplicate IDs");

    const secondAdd = await call("/api/users/me/wishlist", { method: "POST", token: buyer.token, body: { listingId: listingIds.second.toString() } });
    assert.equal(secondAdd.status, 201, JSON.stringify(secondAdd.body));
    assert.equal(secondAdd.body.wishlistCount, 2);

    const otherAdd = await call("/api/users/me/wishlist", { method: "POST", token: otherBuyer.token, body: { listingId: listingIds.first.toString() } });
    assert.equal(otherAdd.status, 201, JSON.stringify(otherAdd.body));
    assert.equal(otherAdd.body.wishlistCount, 1);

    // Listing details, ordering, and own-wishlist-only scope.
    const buyerWishlist = await call("/api/users/me/wishlist", { token: buyer.token });
    assert.equal(buyerWishlist.status, 200, JSON.stringify(buyerWishlist.body));
    assert.equal(buyerWishlist.body.count, 2);
    assert.deepEqual(buyerWishlist.body.listings.map((listing) => listing.id), [listingIds.second.toString(), listingIds.first.toString()]);
    assert.equal(buyerWishlist.body.listings[0].title, "Wishlist Second Lamp");
    assert.equal(buyerWishlist.body.listings[0].description, "Wishlist Second Lamp description");
    assert.equal(buyerWishlist.body.listings[0].price, 120);
    assert.equal(buyerWishlist.body.listings[0].condition, "used");
    assert.equal(buyerWishlist.body.listings[0].location, "Dhaka");
    assert.equal(buyerWishlist.body.listings[0].category.name, "Wishlist Active Category");
    assert.deepEqual(buyerWishlist.body.listings[0].sellerTrust, { averageRating: null, reviewCount: 0 });
    assert.deepEqual(buyerWishlist.body.listings[0].images, []);

    const scopedWishlist = await call(`/api/users/me/wishlist?userId=${otherBuyer.user._id}`, { token: buyer.token });
    assert.deepEqual(scopedWishlist.body.listings.map((listing) => listing.id), [listingIds.second.toString(), listingIds.first.toString()], "query parameters cannot change wishlist scope");

    const otherWishlist = await call("/api/users/me/wishlist", { token: otherBuyer.token });
    assert.equal(otherWishlist.body.count, 1);
    assert.equal(otherWishlist.body.listings[0].id, listingIds.first.toString());

    const sellerAdd = await call("/api/users/me/wishlist", { method: "POST", token: seller.token, body: { listingId: listingIds.second.toString() } });
    assert.equal(sellerAdd.status, 201, JSON.stringify(sellerAdd.body));
    const sellerWishlist = await call("/api/users/me/wishlist", { token: seller.token });
    assert.equal(sellerWishlist.body.count, 1);
    assert.equal(sellerWishlist.body.listings[0].id, listingIds.second.toString(), "seller accounts can use buyer wishlist features");

    // Dashboard count matches available saved listings.
    let buyerDashboard = await call("/api/dashboard/user", { token: buyer.token });
    assert.equal(buyerDashboard.body.stats.wishlistCount, 2);
    const otherDashboard = await call("/api/dashboard/user", { token: otherBuyer.token });
    assert.equal(otherDashboard.body.stats.wishlistCount, 1);
    assert.equal((await call("/api/dashboard/user", { token: seller.token })).body.stats.wishlistCount, 1);

    // Remove isolation, duplicate removal, and synchronized counts.
    const otherRemove = await call(`/api/users/me/wishlist/${listingIds.first}`, { method: "DELETE", token: otherBuyer.token });
    assert.equal(otherRemove.status, 200);
    assert.deepEqual(otherRemove.body, { removed: true, listingId: listingIds.first.toString(), wishlistCount: 0 });
    assert.equal((await database.collection("users").findOne({ _id: buyer.user._id })).wishlist.length, 2, "removing from one wishlist does not modify another user");
    assert.equal((await call("/api/users/me/wishlist", { token: buyer.token })).body.count, 2);

    const buyerRemove = await call(`/api/users/me/wishlist/${listingIds.first}`, { method: "DELETE", token: buyer.token });
    assert.equal(buyerRemove.status, 200);
    assert.deepEqual(buyerRemove.body, { removed: true, listingId: listingIds.first.toString(), wishlistCount: 1 });
    const duplicateRemove = await call(`/api/users/me/wishlist/${listingIds.first}`, { method: "DELETE", token: buyer.token });
    assert.equal(duplicateRemove.status, 200);
    assert.deepEqual(duplicateRemove.body, { removed: false, listingId: listingIds.first.toString(), wishlistCount: 1 });
    assert.deepEqual((await call("/api/users/me/wishlist", { token: buyer.token })).body.listings.map((listing) => listing.id), [listingIds.second.toString()]);
    buyerDashboard = await call("/api/dashboard/user", { token: buyer.token });
    assert.equal(buyerDashboard.body.stats.wishlistCount, 1);
    assert.equal((await call("/api/dashboard/user", { token: otherBuyer.token })).body.stats.wishlistCount, 0);

    // Stale or non-public IDs are excluded from the list and count.
    const missingListingId = new ObjectId();
    await database.collection("users").updateOne(
      { _id: buyer.user._id },
      { $push: { wishlist: { $each: [missingListingId, listingIds.pending] } } },
    );
    const filteredWishlist = await call("/api/users/me/wishlist", { token: buyer.token });
    assert.deepEqual(filteredWishlist.body.listings.map((listing) => listing.id), [listingIds.second.toString()]);
    assert.equal(filteredWishlist.body.count, 1);
    buyerDashboard = await call("/api/dashboard/user", { token: buyer.token });
    assert.equal(buyerDashboard.body.stats.wishlistCount, 1);

    // Seller deletion removes the listing from every wishlist.
    const sellerDelete = await call(`/api/listings/${listingIds.second}`, { method: "DELETE", token: seller.token });
    assert.equal(sellerDelete.status, 204);
    const buyerAfterSellerDelete = await database.collection("users").findOne({ _id: buyer.user._id });
    assert.equal(buyerAfterSellerDelete.wishlist.some((id) => id.toString() === listingIds.second.toString()), false);
    const sellerAfterDelete = await database.collection("users").findOne({ _id: seller.user._id });
    assert.equal(sellerAfterDelete.wishlist.some((id) => id.toString() === listingIds.second.toString()), false);
    assert.equal((await call("/api/users/me/wishlist", { token: buyer.token })).body.count, 0);
    assert.equal((await call("/api/dashboard/user", { token: buyer.token })).body.stats.wishlistCount, 0);
    assert.equal((await call("/api/users/me/wishlist", { token: seller.token })).body.count, 0);

    // Admin deletion also prunes wishlist references.
    const reAddFirst = await call("/api/users/me/wishlist", { method: "POST", token: buyer.token, body: { listingId: listingIds.first.toString() } });
    assert.equal(reAddFirst.status, 201, JSON.stringify(reAddFirst.body));
    assert.equal(reAddFirst.body.wishlistCount, 1);
    const adminDelete = await call(`/api/admin/listings/${listingIds.first}`, { method: "DELETE", token: admin.token });
    assert.equal(adminDelete.status, 204);
    const buyerAfterAdminDelete = await database.collection("users").findOne({ _id: buyer.user._id });
    assert.equal(buyerAfterAdminDelete.wishlist.some((id) => id.toString() === listingIds.first.toString()), false);
    assert.equal((await call("/api/users/me/wishlist", { token: buyer.token })).body.count, 0);
    assert.equal((await call("/api/dashboard/user", { token: buyer.token })).body.stats.wishlistCount, 0);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (closeMongo) await closeMongo();
    await mongo.db(databaseName).dropDatabase().catch(() => undefined);
    await mongo.close();
  }

  async function register(prefix, name, accountType) {
    const email = `${prefix}-${randomBytes(5).toString("hex")}@example.test`;
    const jar = new CookieJar();
    const result = await call("/api/auth/sign-up/email", {
      method: "POST",
      jar,
      body: { name, email, password: "WishlistTest123", image: "https://example.test/avatar.png", accountType },
    });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const tokenResult = await call("/api/auth/token", { jar });
    assert.equal(tokenResult.status, 200);
    const user = await database.collection("users").findOne({ email });
    assert.ok(user);
    return { email, user, token: tokenResult.body.token };
  }

  async function call(path, { method = "GET", token, jar, body } = {}) {
    const response = await fetch(`${origin}/${path.replace(/^\//, "")}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(jar?.header() ? { cookie: jar.header() } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      redirect: "manual",
    });
    jar?.absorb(response.headers.getSetCookie?.() ?? []);
    return { status: response.status, body: await response.json().catch(() => null) };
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
      const name = pair.slice(0, separator).trim(); const value = pair.slice(separator + 1).trim();
      if (attributes.some((attribute) => /^\s*max-age=0\s*$/i.test(attribute))) this.#cookies.delete(name);
      else this.#cookies.set(name, value);
    }
  }
}
