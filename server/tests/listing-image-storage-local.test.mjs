import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const { ListingImageStorageError, isListingImageReference, readListingImage, removeListingImages, storeListingImages } = await import("../dist/modules/listings/imageStorage.js");

const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2, 3, 4, 5]);
const pngImage = { contentType: "image/png", contentBase64: pngBytes.toString("base64") };
const cloudinaryVariables = ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET", "CLOUDINARY_URL"];

async function withEnvironment(overrides, callback) {
  const names = [...new Set([...cloudinaryVariables, "NODE_ENV", "LISTING_IMAGE_DIR", ...Object.keys(overrides)])];
  const original = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  for (const name of cloudinaryVariables) delete process.env[name];
  for (const [name, value] of Object.entries(overrides)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  try {
    return await callback();
  } finally {
    for (const [name, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

test("local development storage validates, stores privately, reads, and cleans up listing images without Cloudinary", async () => {
  const directory = await mkdtemp(join(tmpdir(), "bechedaw-local-listing-images-"));
  try {
    await withEnvironment({ NODE_ENV: "test", LISTING_IMAGE_DIR: directory }, async () => {
      assert.equal(isListingImageReference("../secret.png"), false);
      assert.equal(isListingImageReference("not-a-reference.png"), false);

      const [reference] = await storeListingImages([pngImage]);
      assert.match(reference, /^[0-9a-f-]{36}\.png$/);
      assert.equal(isListingImageReference(reference), true);
      assert.deepEqual(await readFile(join(directory, reference)), pngBytes);
      if (process.platform !== "win32") assert.equal((await stat(join(directory, reference))).mode & 0o777, 0o600);
      assert.deepEqual(await readListingImage(reference), pngBytes);

      await removeListingImages([reference]);
      await assert.rejects(readFile(join(directory, reference)), (error) => error.code === "ENOENT");
      await assert.rejects(readListingImage(reference), (error) => {
        assert.ok(error instanceof ListingImageStorageError);
        assert.equal(error.status, 404);
        return true;
      });
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("missing and invalid local image references return not found instead of a configuration error", async () => {
  const directory = await mkdtemp(join(tmpdir(), "bechedaw-local-listing-images-"));
  try {
    await withEnvironment({ NODE_ENV: "test", LISTING_IMAGE_DIR: directory }, async () => {
      for (const reference of ["../secret.png", "not-a-reference.png", "00000000-0000-4000-8000-000000000000.webp"]) {
        await assert.rejects(readListingImage(reference), (error) => {
          assert.ok(error instanceof ListingImageStorageError);
          assert.equal(error.status, 404);
          assert.equal(error.message, "Image not found.");
          return true;
        });
      }
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("partial Cloudinary configuration and production without Cloudinary configuration fail closed", async () => {
  const directory = await mkdtemp(join(tmpdir(), "bechedaw-local-listing-images-"));
  try {
    await withEnvironment({ NODE_ENV: "test", LISTING_IMAGE_DIR: directory, CLOUDINARY_CLOUD_NAME: "only-cloud-name" }, async () => {
      await assert.rejects(storeListingImages([pngImage]), (error) => {
        assert.ok(error instanceof ListingImageStorageError);
        assert.equal(error.status, 503);
        assert.match(error.message, /not configured/i);
        return true;
      });
    });
    await withEnvironment({ NODE_ENV: "production", LISTING_IMAGE_DIR: directory }, async () => {
      await assert.rejects(storeListingImages([pngImage]), (error) => {
        assert.ok(error instanceof ListingImageStorageError);
        assert.equal(error.status, 503);
        return true;
      });
      await assert.rejects(readListingImage("00000000-0000-4000-8000-000000000000.png"), (error) => {
        assert.ok(error instanceof ListingImageStorageError);
        assert.equal(error.status, 503);
        return true;
      });
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("legacy private local images remain readable when Cloudinary is configured but does not contain the reference", async () => {
  const directory = await mkdtemp(join(tmpdir(), "bechedaw-local-listing-images-"));
  const originalFetch = globalThis.fetch;
  try {
    const reference = "11111111-1111-4111-8111-111111111111.png";
    await writeFile(join(directory, reference), pngBytes);
    globalThis.fetch = async () => new Response(null, { status: 404 });
    await withEnvironment({
      NODE_ENV: "test",
      LISTING_IMAGE_DIR: directory,
      CLOUDINARY_CLOUD_NAME: "legacy-cloud",
      CLOUDINARY_API_KEY: "legacy-key",
      CLOUDINARY_API_SECRET: "legacy-secret",
    }, async () => {
      assert.deepEqual(await readListingImage(reference), pngBytes);
    });
  } finally {
    globalThis.fetch = originalFetch;
    await rm(directory, { recursive: true, force: true });
  }
});
