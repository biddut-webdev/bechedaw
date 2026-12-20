import assert from "node:assert/strict";
import test from "node:test";

const { ListingImageStorageError, storeListingImages } = await import("../dist/modules/listings/imageStorage.js");

const cloudName = "logging-test-cloud";
const apiKey = "cloud-key-1234567890";
const apiSecret = "cloud-secret-9876543210";
const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2, 3, 4, 5]);
const validImage = { contentType: "image/png", contentBase64: pngBytes.toString("base64") };

async function withUploadHarness(fetchImpl, callback) {
  const originalEnvironment = {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
    url: process.env.CLOUDINARY_URL,
  };
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  const logs = [];
  process.env.CLOUDINARY_CLOUD_NAME = cloudName;
  process.env.CLOUDINARY_API_KEY = apiKey;
  process.env.CLOUDINARY_API_SECRET = apiSecret;
  delete process.env.CLOUDINARY_URL;
  globalThis.fetch = fetchImpl;
  console.error = (...args) => { logs.push(args.map(String).join(" ")); };
  try {
    await callback(logs);
  } finally {
    console.error = originalConsoleError;
    globalThis.fetch = originalFetch;
    if (originalEnvironment.cloudName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
    else process.env.CLOUDINARY_CLOUD_NAME = originalEnvironment.cloudName;
    if (originalEnvironment.apiKey === undefined) delete process.env.CLOUDINARY_API_KEY;
    else process.env.CLOUDINARY_API_KEY = originalEnvironment.apiKey;
    if (originalEnvironment.apiSecret === undefined) delete process.env.CLOUDINARY_API_SECRET;
    else process.env.CLOUDINARY_API_SECRET = originalEnvironment.apiSecret;
    if (originalEnvironment.url === undefined) delete process.env.CLOUDINARY_URL;
    else process.env.CLOUDINARY_URL = originalEnvironment.url;
  }
}

async function assertUploadFailure(promise) {
  await assert.rejects(promise, (error) => {
    assert.ok(error instanceof ListingImageStorageError);
    assert.equal(error.status, 502);
    assert.equal(error.message, "Listing image could not be uploaded.");
    return true;
  });
}

function parseLogs(logs) {
  assert.equal(logs.length, 1);
  return JSON.parse(logs[0]);
}

test("Cloudinary HTTP upload failures log structured details without leaking credentials, URLs, or image data", async () => {
  const signature = "f".repeat(40);
  const errorMessage = [
    `Invalid credentials api_key=${apiKey}`,
    `secret=${apiSecret}`,
    `url=cloudinary://${apiKey}:${apiSecret}@${cloudName}`,
    `signed=https://api.cloudinary.com/v1_1/${cloudName}/image/upload?api_key=${apiKey}&signature=${signature}`,
    `image=data:image/png;base64,${validImage.contentBase64}`,
  ].join(" ");

  await withUploadHarness(async () => Response.json({
    error: { name: "AuthorizationError", message: errorMessage },
  }, {
    status: 401,
    headers: { "x-request-id": `upload-${apiKey}` },
  }), async (logs) => {
    await assertUploadFailure(storeListingImages([validImage]));
    const logText = logs[0];
    for (const sensitive of [
      apiKey,
      apiSecret,
      signature,
      validImage.contentBase64,
      "https://api.cloudinary.com",
      `cloudinary://${apiKey}`,
    ]) {
      assert.equal(logText.includes(sensitive), false, `log must not include ${sensitive}`);
    }

    const log = parseLogs(logs);
    assert.equal(log.event, "cloudinary_listing_image_upload_failed");
    assert.equal(log.provider, "cloudinary");
    assert.equal(log.operation, "upload");
    assert.equal(log.errorName, "AuthorizationError");
    assert.equal(log.httpStatus, 401);
    assert.match(log.cloudinaryErrorMessage, /^Invalid credentials/);
    assert.match(log.cloudinaryErrorMessage, /\[REDACTED_URL\]/);
    assert.match(log.cloudinaryErrorMessage, /\[REDACTED_IMAGE\]/);
    assert.match(log.cloudinaryErrorMessage, /secret=\[REDACTED\]/);
    assert.equal(log.requestId, "upload-[REDACTED]");
    assert.equal(log.request.method, "POST");
    assert.equal(log.request.endpoint, "image/upload");
    assert.equal(log.request.cloudName, cloudName);
    assert.match(log.request.publicId, /^bechedaw\/listing-images\/[0-9a-f-]{36}$/);
    assert.equal(log.request.resourceType, "image");
    assert.equal(log.request.deliveryType, "private");
    assert.equal(log.request.format, "png");
    assert.equal(log.request.contentType, "image/png");
    assert.equal(log.request.bytes, pngBytes.length);
    assert.ok(Number.isInteger(log.durationMs) && log.durationMs >= 0);
  });
});

test("Cloudinary network upload failures log the original fetch error with no response status", async () => {
  await withUploadHarness(async () => {
    throw new TypeError(`fetch failed for https://api.cloudinary.com/v1_1/${cloudName}/image/upload?signature=${apiSecret}`);
  }, async (logs) => {
    await assertUploadFailure(storeListingImages([validImage]));
    const logText = logs[0];
    assert.equal(logText.includes(apiKey), false);
    assert.equal(logText.includes(apiSecret), false);
    assert.equal(logText.includes("https://api.cloudinary.com"), false);

    const log = parseLogs(logs);
    assert.equal(log.errorName, "TypeError");
    assert.equal(log.httpStatus, null);
    assert.match(log.cloudinaryErrorMessage, /^fetch failed/);
    assert.match(log.cloudinaryErrorMessage, /\[REDACTED_URL\]/);
    assert.equal(log.request.publicId.startsWith("bechedaw/listing-images/"), true);
    assert.equal(log.request.bytes, pngBytes.length);
  });
});

test("Cloudinary error payloads on HTTP 200 are logged and still produce the same 502 response", async () => {
  await withUploadHarness(async () => Response.json({
    error: { name: "UnexpectedApiError", message: "Upload rejected with HTTP 200" },
  }, { status: 200 }), async (logs) => {
    await assertUploadFailure(storeListingImages([validImage]));
    const log = parseLogs(logs);
    assert.equal(log.errorName, "UnexpectedApiError");
    assert.equal(log.httpStatus, 200);
    assert.equal(log.cloudinaryErrorMessage, "Upload rejected with HTTP 200");
    assert.equal(log.request.publicId.startsWith("bechedaw/listing-images/"), true);
  });
});

test("HTTP upload failures without a Cloudinary error name fall back to the HTTP status text", async () => {
  await withUploadHarness(async () => new Response("not json", {
    status: 503,
    statusText: "Service Unavailable",
  }), async (logs) => {
    await assertUploadFailure(storeListingImages([validImage]));
    const log = parseLogs(logs);
    assert.equal(log.errorName, "CloudinaryHttpError");
    assert.equal(log.httpStatus, 503);
    assert.equal(log.cloudinaryErrorMessage, "Service Unavailable");
  });
});

test("a failing log sink cannot change the upload failure response", async () => {
  await withUploadHarness(async () => Response.json({
    error: { name: "ServerError", message: "Cloudinary failed" },
  }, { status: 500 }), async () => {
    console.error = () => { throw new Error("log sink unavailable"); };
    await assertUploadFailure(storeListingImages([validImage]));
  });
});
