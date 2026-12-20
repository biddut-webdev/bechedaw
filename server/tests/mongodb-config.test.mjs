import assert from "node:assert/strict";
import test from "node:test";

test("MongoDB uses bechedaw in production and only randomized databases in tests", async () => {
  const originalEnvironment = process.env.NODE_ENV;
  const originalUri = process.env.MONGODB_URI;
  const mongodbConfig = await import("../dist/config/mongodb.js");

  try {
    process.env.NODE_ENV = "production";
    process.env.MONGODB_URI = "mongodb://localhost:27017/test";
    assert.equal(mongodbConfig.getMongoDatabase().databaseName, "bechedaw");
    await mongodbConfig.closeMongo();

    process.env.NODE_ENV = "test";
    process.env.MONGODB_URI = "mongodb://localhost:27017/bd_s10_0123456789abcdef";
    assert.equal(mongodbConfig.getMongoDatabase().databaseName, "bd_s10_0123456789abcdef");
    await mongodbConfig.closeMongo();

    for (const protectedName of ["bechedaw", "test", "unscoped"]) {
      process.env.MONGODB_URI = `mongodb://localhost:27017/${protectedName}`;
      assert.throws(
        () => mongodbConfig.getMongoDatabase(),
        /uniquely named isolated MongoDB database/,
      );
      await mongodbConfig.closeMongo();
    }

    process.env.MONGODB_URI = "mongodb://localhost:27017/bechedaw_auth_test_12345_0123456789";
    assert.equal(mongodbConfig.getMongoDatabase().databaseName, "bechedaw_auth_test_12345_0123456789");
  } finally {
    await mongodbConfig.closeMongo();
    if (originalEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnvironment;
    if (originalUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = originalUri;
  }
});
