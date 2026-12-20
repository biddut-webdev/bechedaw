import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readJsonResponse } from "../lib/json-response.ts";

const libDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "../lib");
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith("/protected-api.ts")) {
      if (specifier === "./auth-client") {
        return { url: new URL("./auth-client.stub.mjs", import.meta.url).href, shortCircuit: true };
      }
      if (specifier === "./json-response") {
        return { url: pathToFileURL(resolve(libDirectory, "json-response.ts")).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.test";
const { protectedApi } = await import("../lib/protected-api.ts");

async function withMockFetch(fetchImpl, callback) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    await callback();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("DELETE 204 No Content succeeds without parsing an empty JSON body", async () => {
  const response = new Response(null, { status: 204 });
  assert.equal(response.ok, true);
  assert.equal(await readJsonResponse(response), undefined);
});

test("other successful responses with empty bodies resolve without a JSON parse error", async () => {
  assert.equal(await readJsonResponse(new Response(null, { status: 205 })), undefined);
  assert.equal(await readJsonResponse(new Response("", { status: 200 })), undefined);
});

test("successful JSON responses are still parsed unchanged", async () => {
  assert.deepEqual(
    await readJsonResponse(new Response(JSON.stringify({ removed: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    })),
    { removed: true },
  );
});

test("malformed non-empty JSON responses still fail instead of being hidden", async () => {
  await assert.rejects(
    () => readJsonResponse(new Response("{", { status: 200 })),
    SyntaxError,
  );
});

test("protectedApi returns undefined for a successful empty DELETE response", async () => {
  let request;
  await withMockFetch(async (url, init) => {
    request = { url: String(url), init };
    return new Response(null, { status: 204 });
  }, async () => {
    const result = await protectedApi("/api/listings/listing-123", { method: "DELETE" });
    assert.equal(result, undefined);
  });
  assert.equal(request.url, "https://api.example.test/api/listings/listing-123");
  assert.equal(request.init.method, "DELETE");
  assert.equal(new Headers(request.init.headers).get("authorization"), "Bearer test-protected-token");
});

test("protectedApi still parses JSON responses and surfaces API errors", async () => {
  await withMockFetch(async () => new Response(JSON.stringify({ removed: true }), {
    status: 200,
    headers: { "content-type": "application/json" },
  }), async () => {
    assert.deepEqual(
      await protectedApi("/api/admin/reviews/review-123", { method: "DELETE" }),
      { removed: true },
    );
  });

  await withMockFetch(async () => new Response(JSON.stringify({ error: "Listing not found." }), {
    status: 404,
    headers: { "content-type": "application/json" },
  }), async () => {
    await assert.rejects(
      () => protectedApi("/api/listings/missing", { method: "DELETE" }),
      /Listing not found\./,
    );
  });
});
