import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const libDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "../lib");
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith("/wishlist.ts")) {
      if (specifier === "./protected-api") {
        return { url: pathToFileURL(resolve(libDirectory, "protected-api.ts")).href, shortCircuit: true };
      }
      if (specifier === "./public-api") {
        return { url: pathToFileURL(resolve(libDirectory, "public-api.ts")).href, shortCircuit: true };
      }
    }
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
const { formatSellerTrust, validateReviewInput } = await import("../lib/reviews.ts");
const { addToWishlist, getWishlist, isListingSaved, removeFromWishlist, removeWishlistItem } = await import("../lib/wishlist.ts");

async function withMockFetch(fetchImpl, callback) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    await callback();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("review input validation accepts trimmed valid ratings and rejects invalid values", () => {
  assert.deepEqual(validateReviewInput("5", "  Great condition, fast delivery.  "), {
    ok: true,
    rating: 5,
    comment: "Great condition, fast delivery.",
  });
  assert.deepEqual(validateReviewInput("1", "x".repeat(1000)), { ok: true, rating: 1, comment: "x".repeat(1000) });

  for (const rating of ["", "0", "6", "4.5", "not-a-number"]) {
    assert.deepEqual(validateReviewInput(rating, "Valid comment"), { ok: false, error: "Choose a rating from 1 to 5." });
  }
  assert.deepEqual(validateReviewInput("4", "   "), { ok: false, error: "Review comment is required." });
  assert.deepEqual(validateReviewInput("4", "x".repeat(1001)), { ok: false, error: "Review comment must be 1,000 characters or fewer." });
});

test("seller trust formatting handles new sellers and verified review counts", () => {
  assert.equal(formatSellerTrust({ averageRating: null, reviewCount: 0 }), "New \u00b7 0 verified reviews");
  assert.equal(formatSellerTrust({ averageRating: 5, reviewCount: 1 }), "5.0 / 5 \u00b7 1 verified review");
  assert.equal(formatSellerTrust({ averageRating: 4.5, reviewCount: 3 }), "4.5 / 5 \u00b7 3 verified reviews");
});

test("wishlist helpers detect saved listings and remove only the selected item", () => {
  const listings = [{ id: "first" }, { id: "second" }];
  assert.equal(isListingSaved(listings, "second"), true);
  assert.equal(isListingSaved(listings, "missing"), false);
  assert.deepEqual(removeWishlistItem(listings, "first"), [{ id: "second" }]);
  assert.deepEqual(listings, [{ id: "first" }, { id: "second" }], "removal does not mutate the previous list");
});

test("wishlist API helpers call authenticated user-scoped endpoints", async () => {
  const calls = [];
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).endsWith("/api/users/me/wishlist") && init?.method === "POST") {
      return new Response(JSON.stringify({ saved: true, alreadySaved: false, listingId: "listing-1", wishlistCount: 1 }), {
        status: 201,
        headers: { "content-type": "application/json" },
      });
    }
    if (init?.method === "DELETE") {
      return new Response(JSON.stringify({ removed: true, listingId: "listing/1", wishlistCount: 0 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ listings: [{ id: "listing-1", title: "Saved camera" }], count: 1 }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }, async () => {
    assert.deepEqual(await getWishlist(), { listings: [{ id: "listing-1", title: "Saved camera" }], count: 1 });
    assert.deepEqual(await addToWishlist("listing-1"), { saved: true, alreadySaved: false, listingId: "listing-1", wishlistCount: 1 });
    assert.deepEqual(await removeFromWishlist("listing/1"), { removed: true, listingId: "listing/1", wishlistCount: 0 });
  });

  assert.equal(calls.length, 3);
  assert.equal(calls[0].url, "https://api.example.test/api/users/me/wishlist");
  assert.equal(calls[0].init.method, undefined);
  assert.equal(new Headers(calls[0].init.headers).get("authorization"), "Bearer test-protected-token");

  assert.equal(calls[1].url, "https://api.example.test/api/users/me/wishlist");
  assert.equal(calls[1].init.method, "POST");
  assert.equal(new Headers(calls[1].init.headers).get("authorization"), "Bearer test-protected-token");
  assert.equal(new Headers(calls[1].init.headers).get("content-type"), "application/json");
  assert.deepEqual(JSON.parse(calls[1].init.body), { listingId: "listing-1" });

  assert.equal(calls[2].url, "https://api.example.test/api/users/me/wishlist/listing%2F1");
  assert.equal(calls[2].init.method, "DELETE");
  assert.equal(new Headers(calls[2].init.headers).get("authorization"), "Bearer test-protected-token");
});

test("wishlist API helpers surface backend errors", async () => {
  await withMockFetch(async () => new Response(JSON.stringify({ error: "Listing not found." }), {
    status: 404,
    headers: { "content-type": "application/json" },
  }), async () => {
    await assert.rejects(() => addToWishlist("missing-listing"), /Listing not found\./);
    await assert.rejects(() => getWishlist(), /Listing not found\./);
    await assert.rejects(() => removeFromWishlist("missing-listing"), /Listing not found\./);
  });
});
