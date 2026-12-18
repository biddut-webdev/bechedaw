import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { MongoClient, ObjectId } from "mongodb";
import { ConnectionString } from "mongodb-connection-string-url";
import test from "node:test";

const configuredUri = process.env.MONGODB_URI;
const configuredSecret = process.env.BETTER_AUTH_SECRET;
const skipReason = !configuredUri
  ? "Set MONGODB_URI in server/.env to run public discovery integration tests."
  : !configuredSecret || configuredSecret.length < 32
    ? "Set BETTER_AUTH_SECRET in server/.env to run public discovery integration tests."
    : false;

test("public discovery serves only approved listings and active categories", {
  skip: skipReason,
  timeout: 60_000,
}, async () => {
  const databaseName = `bd_discovery_${randomBytes(8).toString("hex")}`;
  const connectionString = new ConnectionString(configuredUri);
  connectionString.pathname = `/${databaseName}`;
  const isolatedUri = connectionString.toString();
  const mongo = new MongoClient(isolatedUri);
  let server;
  let closeMongo;
  let database;

  try {
    await mongo.connect();
    database = mongo.db(databaseName);
    process.env.MONGODB_URI = isolatedUri;
    process.env.BETTER_AUTH_URL = "http://localhost:4000";
    process.env.CLIENT_ORIGIN = "http://localhost:3000";
    process.env.NODE_ENV = "test";
    const [{ app }, mongodbConfig] = await Promise.all([
      import("../dist/app.js"),
      import("../dist/config/mongodb.js"),
    ]);
    closeMongo = mongodbConfig.closeMongo;
    await mongodbConfig.createMongoClient().connect();

    const categoryId = new ObjectId();
    const inactiveCategoryId = new ObjectId();
    const reviewerId = new ObjectId();
    const reviewId = new ObjectId();
    await database.collection("categories").insertMany([
      { _id: categoryId, name: "Integration category", description: "For API verification.", isActive: true },
      { _id: inactiveCategoryId, name: "Inactive category", isActive: false },
    ]);
    await database.collection("users").insertOne({ _id: reviewerId, name: "Integration Reviewer", role: "user" });
    await database.collection("reviews").insertOne({
      _id: reviewId,
      reviewerId,
      comment: "An actual review fixture from the test database.",
      rating: 5,
      createdAt: new Date(),
    });

    const featuredId = new ObjectId();
    const regularId = new ObjectId();
    const pendingId = new ObjectId();
    await database.collection("listings").insertMany([
      { _id: featuredId, title: "Approved featured fixture", description: "Visible fixture", price: 25, categoryId, condition: "used", location: "Test location", images: ["https://example.test/fixture.jpg"], status: "approved", isFeatured: true, createdAt: new Date() },
      { _id: regularId, title: "Approved regular fixture", description: "Also visible", price: 15, categoryId, condition: "like-new", location: "Second test location", images: [], status: "approved", isFeatured: false, createdAt: new Date() },
      { _id: pendingId, title: "Pending fixture must stay private", description: "Not public", price: 99, categoryId, condition: "new", location: "Hidden location", images: [], status: "pending", isFeatured: true, createdAt: new Date() },
    ]);

    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const origin = `http://127.0.0.1:${address.port}`;

    const featuredResponse = await fetch(`${origin}/api/listings/featured`);
    assert.equal(featuredResponse.status, 200);
    const featured = await featuredResponse.json();
    assert.deepEqual(featured.listings.map((listing) => listing.id), [featuredId.toString()]);
    assert.equal(featured.listings[0].category.name, "Integration category");
    assert.equal(featured.listings[0].location, "Test location");

    const browseResponse = await fetch(`${origin}/api/listings?q=Approved`);
    assert.equal(browseResponse.status, 200);
    const browse = await browseResponse.json();
    assert.deepEqual(new Set(browse.listings.map((listing) => listing.id)), new Set([featuredId.toString(), regularId.toString()]));
    assert.equal(browse.listings.some((listing) => listing.id === pendingId.toString()), false);

    const categoryResponse = await fetch(`${origin}/api/categories`);
    assert.equal(categoryResponse.status, 200);
    const categories = await categoryResponse.json();
    assert.deepEqual(categories.categories.map((category) => category.id), [categoryId.toString()]);

    const byCategoryResponse = await fetch(`${origin}/api/listings?categoryId=${categoryId}`);
    assert.equal(byCategoryResponse.status, 200);
    const byCategory = await byCategoryResponse.json();
    assert.equal(byCategory.listings.length, 2);

    const detailResponse = await fetch(`${origin}/api/listings/${featuredId}`);
    assert.equal(detailResponse.status, 200);
    assert.equal((await detailResponse.json()).listing.title, "Approved featured fixture");

    const pendingDetailResponse = await fetch(`${origin}/api/listings/${pendingId}`);
    assert.equal(pendingDetailResponse.status, 404);

    const testimonialsResponse = await fetch(`${origin}/api/reviews/testimonials`);
    assert.equal(testimonialsResponse.status, 200);
    const testimonials = await testimonialsResponse.json();
    assert.equal(testimonials.testimonials.length, 1);
    assert.equal(testimonials.testimonials[0].id, reviewId.toString());
    assert.equal(testimonials.testimonials[0].reviewerName, "Integration Reviewer");

    const noResultsResponse = await fetch(`${origin}/api/listings?q=no-such-item-${randomBytes(4).toString("hex")}`);
    assert.equal(noResultsResponse.status, 200);
    assert.deepEqual((await noResultsResponse.json()).listings, []);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (closeMongo) await closeMongo();
    await mongo.db(databaseName).dropDatabase().catch(() => undefined);
    await mongo.close();
  }
});
