import { createHash } from "node:crypto";

export function createMockCloudinary({
  cloudName = "bechedaw-test-cloud",
  apiKey = "test-cloudinary-key",
  apiSecret = "test-cloudinary-secret",
} = {}) {
  const originalFetch = globalThis.fetch;
  const assets = new Map();
  const uploads = [];
  const downloads = [];
  const destroys = [];
  let uploadAttempts = 0;
  let failUploadAt = 0;
  let uploadFailureStatus = 500;
  let uploadFailureError = { name: "MockCloudinaryError", message: "Mock Cloudinary upload failure" };
  let uploadFailureRequestId = null;
  let nextUploadNetworkError = null;
  let failNextDestroy = false;

  function sign(parameters) {
    const payload = Object.entries(parameters)
      .filter(([, value]) => value !== null && value !== undefined && value !== "")
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, value]) => `${key}=${value}`.replace(/&/g, "%26"))
      .join("&");
    return createHash("sha1").update(payload + apiSecret).digest("hex");
  }

  function formFields(form) {
    const fields = {};
    for (const [key, value] of form.entries()) fields[key] = value;
    return fields;
  }

  function signedFormFields(fields) {
    return Object.fromEntries(
      Object.entries(fields).filter(([key, value]) => typeof value === "string" && !["file", "api_key", "signature"].includes(key)),
    );
  }

  function formatForContentType(contentType) {
    if (contentType === "image/png") return "png";
    if (contentType === "image/webp") return "webp";
    return "jpg";
  }

  async function mockFetch(input, init = {}) {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    const method = (init.method ?? "GET").toUpperCase();
    if (url.origin !== "https://api.cloudinary.com") return originalFetch(input, init);

    if (url.pathname === `/v1_1/${cloudName}/image/upload` && method === "POST") {
      uploadAttempts += 1;
      const fields = formFields(init.body);
      const expectedSignature = sign(signedFormFields(fields));
      const file = fields.file;
      const bytes = file && typeof file.arrayBuffer === "function" ? Buffer.from(await file.arrayBuffer()) : Buffer.alloc(0);
      const format = formatForContentType(file?.type);
      const record = {
        fields,
        filename: file?.name,
        contentType: file?.type,
        bytes,
        publicId: fields.public_id,
        type: fields.type,
        apiKey: fields.api_key,
        signatureValid: fields.signature === expectedSignature,
      };
      uploads.push(record);
      if (nextUploadNetworkError) {
        const error = nextUploadNetworkError;
        nextUploadNetworkError = null;
        throw error;
      }
      if (fields.api_key !== apiKey || !record.signatureValid) {
        return Response.json({ error: { message: "Invalid Cloudinary signature" } }, { status: 401 });
      }
      if (failUploadAt && uploadAttempts === failUploadAt) {
        failUploadAt = 0;
        return Response.json({ error: uploadFailureError }, {
          status: uploadFailureStatus,
          headers: uploadFailureRequestId ? { "x-request-id": uploadFailureRequestId } : undefined,
        });
      }
      if (typeof fields.public_id !== "string" || !fields.public_id) {
        return Response.json({ error: { message: "public_id is required" } }, { status: 400 });
      }
      const asset = { publicId: fields.public_id, bytes, format, contentType: file?.type, type: fields.type };
      assets.set(fields.public_id, asset);
      return Response.json({
        public_id: fields.public_id,
        format,
        resource_type: "image",
        type: fields.type,
        bytes: bytes.length,
        secure_url: `https://res.cloudinary.com/${cloudName}/image/private/${fields.public_id}.${format}`,
      });
    }

    if (url.pathname === `/v1_1/${cloudName}/image/download` && method === "GET") {
      const params = Object.fromEntries(url.searchParams.entries());
      const signed = {
        timestamp: params.timestamp,
        public_id: params.public_id,
        format: params.format,
        type: params.type,
      };
      const signatureValid = params.signature === sign(signed);
      const record = { params, signatureValid, apiKey: params.api_key };
      downloads.push(record);
      if (params.api_key !== apiKey || !signatureValid) {
        return Response.json({ error: { message: "Invalid Cloudinary signature" } }, { status: 401 });
      }
      if (params.type !== "private") return new Response(null, { status: 404 });
      const asset = assets.get(params.public_id);
      if (!asset) return new Response(null, { status: 404 });
      return new Response(new Uint8Array(asset.bytes), {
        status: 200,
        headers: { "content-type": asset.contentType ?? "application/octet-stream" },
      });
    }

    if (url.pathname === `/v1_1/${cloudName}/image/destroy` && method === "POST") {
      const fields = formFields(init.body);
      const signatureValid = fields.signature === sign(signedFormFields(fields));
      destroys.push({
        publicId: fields.public_id,
        type: fields.type,
        apiKey: fields.api_key,
        signatureValid,
      });
      if (fields.api_key !== apiKey || !signatureValid) {
        return Response.json({ error: { message: "Invalid Cloudinary signature" } }, { status: 401 });
      }
      if (failNextDestroy) {
        failNextDestroy = false;
        return Response.json({ error: { message: "Mock Cloudinary destroy failure" } }, { status: 500 });
      }
      const existed = assets.delete(fields.public_id);
      return Response.json({ result: existed ? "ok" : "not found" });
    }

    return new Response(null, { status: 404 });
  }

  return {
    cloudName,
    apiKey,
    apiSecret,
    assets,
    uploads,
    downloads,
    destroys,
    fetch: mockFetch,
    restore() {
      globalThis.fetch = originalFetch;
    },
    failUploadOnCall(callNumber, options = {}) {
      if (typeof options === "number") options = { status: options };
      failUploadAt = callNumber;
      uploadFailureStatus = options.status ?? 500;
      uploadFailureError = options.error ?? { name: "MockCloudinaryError", message: "Mock Cloudinary upload failure" };
      uploadFailureRequestId = options.requestId ?? null;
    },
    failNextUploadWith(error) {
      nextUploadNetworkError = error;
    },
    failNextDestroyOnce() {
      failNextDestroy = true;
    },
  };
}
