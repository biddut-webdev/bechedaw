import "dotenv/config";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { MongoClient } from "mongodb";
import { ConnectionString } from "mongodb-connection-string-url";
import test from "node:test";

const configuredUri = process.env.MONGODB_URI;
const configuredSecret = process.env.BETTER_AUTH_SECRET;
const skipReason = !configuredUri
  ? "Set MONGODB_URI in server/.env to run MongoDB-backed auth integration tests."
  : !configuredSecret || configuredSecret.length < 32
    ? "Set BETTER_AUTH_SECRET (at least 32 characters) in server/.env to run auth integration tests."
    : false;

test("Better Auth registration, duplicate email, login, session, logout, and protected API", {
  skip: skipReason,
  timeout: 60_000,
}, async () => {
  const databaseName = `bechedaw_auth_test_${process.pid}_${randomBytes(5).toString("hex")}`;
  // MongoDB URIs can contain comma-separated hosts, which WHATWG URL rejects.
  // Use the connection-string parser used by the MongoDB driver so SRV and
  // multi-host Atlas URIs retain their hosts, credentials, and query options.
  const parsedUri = new ConnectionString(configuredUri);
  parsedUri.pathname = `/${databaseName}`;
  const isolatedUri = parsedUri.toString();
  const mongo = new MongoClient(isolatedUri);
  let appServer;
  let closeMongo;
  let database;
  let port;

  try {
    await mongo.connect();
    database = mongo.db(databaseName);

    const portProbe = createServer();
    await new Promise((resolve, reject) => {
      portProbe.once("error", reject);
      portProbe.listen(0, "127.0.0.1", resolve);
    });
    const address = portProbe.address();
    assert.ok(address && typeof address !== "string");
    port = address.port;
    await new Promise((resolve, reject) => portProbe.close((error) => error ? reject(error) : resolve()));

    process.env.MONGODB_URI = isolatedUri;
    process.env.BETTER_AUTH_SECRET = configuredSecret;
    process.env.BETTER_AUTH_URL = `http://localhost:${port}`;
    process.env.CLIENT_ORIGIN = "http://localhost:3000";
    process.env.NODE_ENV = "test";

    const [{ app }, mongodbConfig] = await Promise.all([
      import("../dist/app.js"),
      import("../dist/config/mongodb.js"),
    ]);
    closeMongo = mongodbConfig.closeMongo;
    // Let Better Auth initialize its own auth collection indexes. connectMongo()
    // also creates a differently named auth_users email index, which conflicts
    // with Better Auth's index for the same key on MongoDB.
    await mongodbConfig.createMongoClient().connect();

    appServer = app.listen(port, "127.0.0.1");
    await new Promise((resolve, reject) => {
      appServer.once("listening", resolve);
      appServer.once("error", reject);
    });

    const origin = `http://127.0.0.1:${port}`;
    const buyerEmail = `buyer-${randomBytes(6).toString("hex")}@example.test`;
    const password = "TestPassword123";
    const buyerCookies = new CookieJar();

    const registration = await request("/api/auth/sign-up/email", {
      method: "POST",
      jar: buyerCookies,
      body: {
        name: "Integration Buyer",
        email: buyerEmail,
        password,
        image: "https://example.test/buyer.png",
        accountType: "buyer",
        role: "admin",
      },
    });
    assert.equal(registration.status, 200, JSON.stringify(registration.body));
    assert.ok(buyerCookies.header(), "sign-up should set a persistent session cookie");

    const businessBuyer = await database.collection("users").findOne({ email: buyerEmail });
    assert.ok(businessBuyer, "registration should create the business user");
    assert.equal(businessBuyer.role, "user", "client-supplied role must not set privileges");
    assert.equal(businessBuyer.sellerStatus, undefined);
    assert.equal(Object.hasOwn(businessBuyer, "password"), false, "business users must not duplicate Better Auth credentials");

    const storedAccount = await database.collection("auth_accounts").findOne({ userId: businessBuyer._id.toHexString() });
    assert.ok(storedAccount?.password, "Better Auth should store a credential hash");
    assert.notEqual(storedAccount.password, password, "password must never be stored as plaintext");

    const duplicate = await request("/api/auth/sign-up/email", {
      method: "POST",
      jar: new CookieJar(),
      body: {
        name: "Duplicate Buyer",
        email: buyerEmail,
        password,
        image: "https://example.test/duplicate.png",
        accountType: "buyer",
      },
    });
    assert.equal(duplicate.status, 409, JSON.stringify(duplicate.body));

    const sessionReload = await request("/api/auth/get-session", { jar: buyerCookies });
    assert.equal(sessionReload.status, 200);
    assert.equal(sessionReload.body?.user?.email, buyerEmail, "session should survive a fresh request");

    const noToken = await fetch(`${origin}/api/users/me`);
    assert.equal(noToken.status, 401, "protected API should reject an anonymous request");

    const tokenResponse = await request("/api/auth/token", { jar: buyerCookies });
    assert.equal(tokenResponse.status, 200, JSON.stringify(tokenResponse.body));
    assert.equal(typeof tokenResponse.body?.token, "string");

    const authenticatedApi = await fetch(`${origin}/api/users/me`, {
      headers: { Authorization: `Bearer ${tokenResponse.body.token}` },
    });
    assert.equal(authenticatedApi.status, 200);
    assert.equal((await authenticatedApi.json()).user.email, buyerEmail);

    const loginCookies = new CookieJar();
    const login = await request("/api/auth/sign-in/email", {
      method: "POST",
      jar: loginCookies,
      body: { email: buyerEmail, password },
    });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    assert.ok(loginCookies.header());

    const invalidLogin = await request("/api/auth/sign-in/email", {
      method: "POST",
      jar: new CookieJar(),
      body: { email: buyerEmail, password: "IncorrectPassword123" },
    });
    assert.equal(invalidLogin.status, 401);

    const sessions = await database.collection("auth_sessions").countDocuments({ userId: businessBuyer._id.toHexString() });
    assert.ok(sessions >= 1, "login should persist a server-side session");

    const logout = await request("/api/auth/sign-out", { method: "POST", jar: loginCookies });
    assert.equal(logout.status, 200, JSON.stringify(logout.body));

    const afterLogout = await request("/api/auth/get-session", { jar: loginCookies });
    assert.equal(afterLogout.body, null, "logout should invalidate the session");

    const sellerEmail = `seller-${randomBytes(6).toString("hex")}@example.test`;
    const sellerRegistration = await request("/api/auth/sign-up/email", {
      method: "POST",
      jar: new CookieJar(),
      body: {
        name: "Integration Seller",
        email: sellerEmail,
        password,
        image: "https://example.test/seller.png",
        accountType: "seller",
      },
    });
    assert.equal(sellerRegistration.status, 200, JSON.stringify(sellerRegistration.body));
    const businessSeller = await database.collection("users").findOne({ email: sellerEmail });
    assert.equal(businessSeller?.role, "seller");
    assert.equal(businessSeller?.sellerStatus, "pending");
  } finally {
    if (appServer) await new Promise((resolve) => appServer.close(resolve));
    if (closeMongo) await closeMongo();
    await mongo.db(databaseName).dropDatabase().catch(() => undefined);
    await mongo.close();
  }

  async function request(path, { method = "GET", jar, body } = {}) {
    const response = await fetch(`http://127.0.0.1:${port}/${path.replace(/^\//, "")}`, {
      method,
      headers: {
        ...(body ? { "content-type": "application/json" } : {}),
        ...(jar?.header() ? { cookie: jar.header() } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    jar?.absorb(response.headers.getSetCookie?.() ?? []);
    return {
      status: response.status,
      body: await response.json().catch(() => null),
    };
  }
});

class CookieJar {
  #cookies = new Map();

  header() {
    return [...this.#cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  }

  absorb(setCookies) {
    for (const cookie of setCookies) {
      const [pair, ...attributes] = cookie.split(";");
      const separator = pair.indexOf("=");
      if (separator < 0) continue;
      const name = pair.slice(0, separator).trim();
      const value = pair.slice(separator + 1).trim();
      if (attributes.some((attribute) => /^\s*max-age=0\s*$/i.test(attribute))) {
        this.#cookies.delete(name);
      } else {
        this.#cookies.set(name, value);
      }
    }
  }
}
