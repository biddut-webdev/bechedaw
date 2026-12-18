import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

const { privateKey, publicKey } = await generateKeyPair("EdDSA");
const keyId = "authorization-test-key";
const publicJwk = { ...(await exportJWK(publicKey)), kid: keyId, alg: "EdDSA", use: "sig" };
const jwksServer = createServer((_request, response) => {
  response.writeHead(200, { "content-type": "application/json", "cache-control": "public, max-age=300" });
  response.end(JSON.stringify({ keys: [publicJwk] }));
});
await new Promise((resolve) => jwksServer.listen(0, "127.0.0.1", resolve));
const address = jwksServer.address();
process.env.BETTER_AUTH_URL = `http://127.0.0.1:${address.port}`;

const { authenticate } = await import("../dist/middleware/authenticate.js");
const { authorizeOwner } = await import("../dist/middleware/authorizeOwner.js");
const { authorizeRole, requireApprovedSeller } = await import("../dist/middleware/authorizeRole.js");

const objectId = "64b000000000000000000001";

function invoke(middleware, request = {}) {
  const result = { status: 200, body: undefined, continued: false, error: undefined };
  const response = {
    status(status) { result.status = status; return this; },
    json(body) { result.body = body; return this; },
  };
  middleware(request, response, (error) => {
    result.continued = true;
    result.error = error;
  });
  return result;
}

function invokeAsync(middleware, request = {}) {
  return new Promise((resolve) => {
    const result = { status: 200, body: undefined, continued: false, error: undefined };
    const response = {
      status(status) { result.status = status; return this; },
      json(body) { result.body = body; resolve(result); return this; },
    };
    middleware(request, response, (error) => {
      result.continued = true;
      result.error = error;
      resolve(result);
    });
  });
}

test("authentication middleware rejects missing bearer token", () => {
  const result = invoke(authenticate, { header: () => undefined });
  assert.equal(result.status, 401);
  assert.equal(result.continued, false);
});

test("authentication middleware verifies JWT signature, issuer, and audience", async () => {
  const token = await new SignJWT({ id: "signed-user" })
    .setProtectedHeader({ alg: "EdDSA", kid: keyId })
    .setSubject("not-an-object-id")
    .setIssuer(process.env.BETTER_AUTH_URL)
    .setAudience(process.env.BETTER_AUTH_URL)
    .setExpirationTime("2m")
    .sign(privateKey);

  const result = await invokeAsync(authenticate, { header: () => `Bearer ${token}` });
  assert.equal(result.status, 401);
  assert.equal(result.body.error, "Invalid authentication token.");

  const [header, payload, signature] = token.split(".");
  const changedSignature = `${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
  const forged = `${header}.${payload}.${changedSignature}`;
  const forgedResult = await invokeAsync(authenticate, { header: () => `Bearer ${forged}` });
  assert.equal(forgedResult.status, 401);
  assert.equal(forgedResult.body.error, "Invalid or expired authentication token.");
});

test("role middleware allows only the requested business role", () => {
  const user = { role: "user" };
  assert.equal(invoke(authorizeRole("user"), { authUser: user }).continued, true);
  assert.equal(invoke(authorizeRole("admin"), { authUser: user }).status, 403);
  assert.equal(invoke(authorizeRole("admin"), {}).status, 401);
});

test("seller middleware requires seller role and approved business status", () => {
  assert.equal(invoke(requireApprovedSeller, { authUser: { role: "seller", sellerStatus: "pending" } }).status, 403);
  assert.equal(invoke(requireApprovedSeller, { authUser: { role: "user" } }).status, 403);
  assert.equal(invoke(requireApprovedSeller, { authUser: { role: "seller", sellerStatus: "approved" } }).continued, true);
});

test("ownership middleware uses the authenticated business user ID", () => {
  assert.equal(invoke(authorizeOwner(), { authUser: { _id: { toHexString: () => objectId } }, params: { userId: objectId } }).continued, true);
  assert.equal(invoke(authorizeOwner(), { authUser: { _id: { toHexString: () => objectId } }, params: { userId: "64b000000000000000000002" } }).status, 403);
  assert.equal(invoke(authorizeOwner(), { params: { userId: objectId } }).status, 401);
});

test.after(async () => {
  await new Promise((resolve, reject) => jwksServer.close((error) => error ? reject(error) : resolve()));
});
