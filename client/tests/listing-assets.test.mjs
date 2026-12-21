import assert from "node:assert/strict";
import test from "node:test";

process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.test/";
const { resolveApiAssetUrl, resolveListingImageUrl } = await import("../lib/public-api.ts");

test("listing image URLs resolve relative API asset paths against the configured API origin", () => {
  assert.equal(resolveApiAssetUrl("/api/listings/images/listing-image.png"), "https://api.example.test/api/listings/images/listing-image.png");
  assert.equal(resolveApiAssetUrl("api/listings/images/listing-image.png"), "https://api.example.test/api/listings/images/listing-image.png");
  assert.equal(resolveApiAssetUrl("  /api/listings/images/listing-image.png  "), "https://api.example.test/api/listings/images/listing-image.png");
  assert.equal(resolveApiAssetUrl(""), "");
  assert.equal(resolveApiAssetUrl("   "), "");
});

test("listing image URLs preserve absolute, protocol-relative, data and blob URLs", () => {
  for (const value of [
    "https://res.cloudinary.com/demo/image/upload/listing.png",
    "http://localhost:4000/api/listings/images/listing-image.png",
    "//cdn.example.test/listing.png",
    "data:image/png;base64,AAAA",
    "blob:https://bechedaw.example.test/listing",
  ]) {
    assert.equal(resolveApiAssetUrl(value), value);
  }
});

test("listing image selection handles missing, invalid, and non-string image entries", () => {
  assert.equal(resolveListingImageUrl(["/api/listings/images/listing-image.png"]), "https://api.example.test/api/listings/images/listing-image.png");
  assert.equal(resolveListingImageUrl(["/api/listings/images/listing-image.png", "/api/listings/images/second.png"], 1), "https://api.example.test/api/listings/images/second.png");
  assert.equal(resolveListingImageUrl(undefined), "");
  assert.equal(resolveListingImageUrl("not-an-array"), "");
  assert.equal(resolveListingImageUrl([]), "");
  assert.equal(resolveListingImageUrl([null, 42, "", "   "]), "");
  assert.equal(resolveListingImageUrl(["/api/listings/images/listing-image.png"], -1), "");
  assert.equal(resolveListingImageUrl(["/api/listings/images/listing-image.png"], 1.5), "");
});
