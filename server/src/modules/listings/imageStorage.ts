import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getCloudinaryConfig, type CloudinaryConfig } from "../../config/env.ts";

const imageTypes = new Map([["image/jpeg", ".jpg"], ["image/png", ".png"], ["image/webp", ".webp"]]);
const cloudinaryApiBase = "https://api.cloudinary.com";
const listingImageFolder = "bechedaw/listing-images";
const requestTimeoutMs = 15_000;
const localDirectoryDefault = fileURLToPath(new URL("../../../private-listing-images/", import.meta.url));
const imageReferencePattern = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;
const parsedReferencePattern = /^([0-9a-f-]{36})\.(jpg|png|webp)$/;

export interface UploadedImage { contentType: string; contentBase64: string }

interface DecodedImage { bytes: Buffer; contentType: string; extension: string }

export class ListingImageStorageError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ListingImageStorageError";
    this.status = status;
  }
}

function decodeImage(image: UploadedImage): DecodedImage {
  const extension = imageTypes.get(image?.contentType);
  if (!extension || typeof image?.contentBase64 !== "string") {
    throw new ListingImageStorageError("Images must be JPEG, PNG, or WebP files.", 400);
  }
  const encoded = image.contentBase64.replace(/^data:[^,]+;base64,/, "");
  const bytes = Buffer.from(encoded, "base64");
  if (!bytes.length || bytes.toString("base64") !== encoded.replace(/\s/g, "")) {
    throw new ListingImageStorageError("An uploaded image is invalid.", 400);
  }
  const valid = image.contentType === "image/jpeg"
    ? bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
    : image.contentType === "image/png"
      ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP";
  if (!valid) throw new ListingImageStorageError("An uploaded image does not match its file type.", 400);
  return { bytes, contentType: image.contentType, extension };
}

export function isListingImageReference(value: unknown): boolean {
  return typeof value === "string" && imageReferencePattern.test(value);
}

function parseReference(reference: string): { publicId: string; format: string } | undefined {
  const match = typeof reference === "string" ? reference.match(parsedReferencePattern) : null;
  if (!match) return undefined;
  return { publicId: `${listingImageFolder}/${match[1]}`, format: match[2] };
}

function cloudinaryEnvironmentConfigured(): boolean {
  return ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET", "CLOUDINARY_URL"]
    .some((name) => Boolean(process.env[name]?.trim()));
}

function useLocalStorage(): boolean {
  return !cloudinaryEnvironmentConfigured() && process.env.NODE_ENV !== "production";
}

function localDirectory(): string {
  return resolve(process.env.LISTING_IMAGE_DIR?.trim() || localDirectoryDefault);
}

function isMissingFileError(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "ENOENT");
}

async function storeLocalImages(images: DecodedImage[]): Promise<string[]> {
  const directory = localDirectory();
  const stored: string[] = [];
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    for (const image of images) {
      const reference = `${randomUUID()}${image.extension}`;
      await writeFile(join(directory, reference), image.bytes, { flag: "wx", mode: 0o600 });
      stored.push(reference);
    }
    return stored;
  } catch (error) {
    await Promise.allSettled(stored.map((reference) => rm(join(directory, reference), { force: true })));
    if (error instanceof ListingImageStorageError) throw error;
    throw new ListingImageStorageError("Listing image could not be uploaded.", 502);
  }
}

async function readLocalImage(reference: string): Promise<Buffer> {
  try {
    return await readFile(join(localDirectory(), reference));
  } catch (error) {
    if (isMissingFileError(error)) throw new ListingImageStorageError("Image not found.", 404);
    throw new ListingImageStorageError("Listing image could not be loaded.", 502);
  }
}

async function readLocalImageIfPresent(reference: string): Promise<Buffer | null> {
  try {
    return await readLocalImage(reference);
  } catch (error) {
    if (error instanceof ListingImageStorageError && error.status === 404) return null;
    throw error;
  }
}

function config(): CloudinaryConfig {
  try {
    return getCloudinaryConfig();
  } catch {
    throw new ListingImageStorageError("Listing image storage is not configured.", 503);
  }
}

function sign(parameters: Record<string, string>, apiSecret: string): string {
  const payload = Object.entries(parameters)
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`.replace(/&/g, "%26"))
    .join("&");
  return createHash("sha1").update(payload + apiSecret).digest("hex");
}

function cloudinaryUrl(configValue: CloudinaryConfig, path: string): string {
  return `${cloudinaryApiBase}/v1_1/${encodeURIComponent(configValue.cloudName)}/${path}`;
}

function extractCloudinaryError(payload: unknown): { name?: string; message?: string } {
  if (!payload || typeof payload !== "object") return {};
  const rawError = (payload as Record<string, unknown>).error;
  if (typeof rawError === "string") return { message: rawError };
  if (!rawError || typeof rawError !== "object") return {};
  const error = rawError as Record<string, unknown>;
  return {
    name: typeof error.name === "string" ? error.name : undefined,
    message: typeof error.message === "string" ? error.message : undefined,
  };
}

function sanitizeLogText(value: unknown, secrets: string[], maxLength: number): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  let text = value;
  for (const secret of secrets) {
    if (!secret) continue;
    for (const variant of new Set([secret, encodeURIComponent(secret)])) {
      text = text.split(variant).join("[REDACTED]");
    }
  }
  text = text
    .replace(/data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+/gi, "[REDACTED_IMAGE]")
    .replace(/cloudinary:\/\/[^\s"'<>]+/gi, "[REDACTED_URL]")
    .replace(/https?:\/\/[^\s"'<>]+/gi, "[REDACTED_URL]")
    .replace(/\b(api_key|api_secret|secret|password|signature|token|authorization)\s*[:=]\s*[^&\s"',;]+/gi, (_match, key: string) => `${key}=[REDACTED]`)
    .replace(/\b[0-9a-f]{40}\b/gi, "[REDACTED]")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
}

function logUploadFailure(
  configValue: CloudinaryConfig,
  image: { bytes: Buffer; contentType: string; extension: string },
  publicId: string,
  details: {
    errorName: string;
    httpStatus: number | null;
    cloudinaryErrorMessage: string | null;
    durationMs: number;
    requestId?: string | null;
  },
): void {
  const secrets = [configValue.apiKey, configValue.apiSecret];
  const requestId = sanitizeLogText(details.requestId, secrets, 120);
  const entry = {
    event: "cloudinary_listing_image_upload_failed",
    provider: "cloudinary",
    operation: "upload",
    request: {
      method: "POST",
      endpoint: "image/upload",
      cloudName: configValue.cloudName,
      publicId,
      resourceType: "image",
      deliveryType: "private",
      format: image.extension.slice(1),
      contentType: image.contentType,
      bytes: image.bytes.length,
    },
    errorName: sanitizeLogText(details.errorName, secrets, 120) ?? "UnknownError",
    httpStatus: details.httpStatus,
    cloudinaryErrorMessage: sanitizeLogText(details.cloudinaryErrorMessage, secrets, 500),
    durationMs: details.durationMs,
    ...(requestId ? { requestId } : {}),
  };
  try {
    console.error(JSON.stringify(entry));
  } catch {
    // Logging must never change the API response.
  }
}

async function uploadImage(
  image: { bytes: Buffer; contentType: string; extension: string },
  reference: string,
  publicId: string,
  configValue: CloudinaryConfig,
): Promise<void> {
  const parameters = {
    public_id: publicId,
    timestamp: Math.floor(Date.now() / 1000).toString(),
    type: "private",
    unique_filename: "false",
    use_filename: "false",
    overwrite: "false",
  };
  const form = new FormData();
  form.append("file", new Blob([Uint8Array.from(image.bytes)], { type: image.contentType }), reference);
  for (const [key, value] of Object.entries(parameters)) form.append(key, value);
  form.append("api_key", configValue.apiKey);
  form.append("signature", sign(parameters, configValue.apiSecret));

  const startedAt = Date.now();
  let response: Response;
  try {
    response = await globalThis.fetch(cloudinaryUrl(configValue, "image/upload"), {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
  } catch (error) {
    logUploadFailure(configValue, image, publicId, {
      errorName: error instanceof Error ? error.name : typeof error === "object" && error && "name" in error ? String(error.name) : "UnknownError",
      httpStatus: null,
      cloudinaryErrorMessage: error instanceof Error ? error.message : null,
      durationMs: Date.now() - startedAt,
    });
    throw new ListingImageStorageError("Listing image could not be uploaded.", 502);
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  const requestId = response.headers.get("x-request-id") ?? response.headers.get("x-cloudinary-request-id");

  if (!response.ok) {
    const cloudinaryError = extractCloudinaryError(payload);
    logUploadFailure(configValue, image, publicId, {
      errorName: cloudinaryError.name ?? "CloudinaryHttpError",
      httpStatus: response.status,
      cloudinaryErrorMessage: cloudinaryError.message ?? response.statusText ?? null,
      durationMs: Date.now() - startedAt,
      requestId,
    });
    throw new ListingImageStorageError("Listing image could not be uploaded.", 502);
  }

  if (payload && typeof payload === "object" && "error" in payload) {
    const cloudinaryError = extractCloudinaryError(payload);
    logUploadFailure(configValue, image, publicId, {
      errorName: cloudinaryError.name ?? "CloudinaryApiError",
      httpStatus: response.status,
      cloudinaryErrorMessage: cloudinaryError.message ?? null,
      durationMs: Date.now() - startedAt,
      requestId,
    });
    throw new ListingImageStorageError("Listing image could not be uploaded.", 502);
  }
}

async function destroyImage(publicId: string, configValue: CloudinaryConfig): Promise<void> {
  const parameters = {
    public_id: publicId,
    timestamp: Math.floor(Date.now() / 1000).toString(),
    type: "private",
  };
  const form = new FormData();
  for (const [key, value] of Object.entries(parameters)) form.append(key, value);
  form.append("api_key", configValue.apiKey);
  form.append("signature", sign(parameters, configValue.apiSecret));

  let response: Response;
  try {
    response = await globalThis.fetch(cloudinaryUrl(configValue, "image/destroy"), {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
  } catch {
    throw new ListingImageStorageError("Listing image could not be removed.", 502);
  }
  if (!response.ok) {
    throw new ListingImageStorageError("Listing image could not be removed.", 502);
  }
}

export async function storeListingImages(images: UploadedImage[]): Promise<string[]> {
  const decodedImages = images.map(decodeImage);
  if (!decodedImages.length) return [];
  if (useLocalStorage()) return storeLocalImages(decodedImages);
  const configValue = config();
  const stored: string[] = [];
  try {
    for (const image of decodedImages) {
      const reference = `${randomUUID()}${image.extension}`;
      const publicId = `${listingImageFolder}/${reference.slice(0, -image.extension.length)}`;
      await uploadImage(image, reference, publicId, configValue);
      stored.push(reference);
    }
    return stored;
  } catch (error) {
    if (stored.length) await removeListingImages(stored).catch(() => undefined);
    throw error;
  }
}

export async function readListingImage(reference: string): Promise<Buffer> {
  const parsed = parseReference(reference);
  if (!parsed) throw new ListingImageStorageError("Image not found.", 404);
  if (useLocalStorage()) return readLocalImage(reference);
  const configValue = config();
  const parameters = {
    timestamp: Math.floor(Date.now() / 1000).toString(),
    public_id: parsed.publicId,
    format: parsed.format,
    type: "private",
  };
  const query = new URLSearchParams({
    ...parameters,
    api_key: configValue.apiKey,
    signature: sign(parameters, configValue.apiSecret),
  });
  let response: Response;
  try {
    response = await globalThis.fetch(`${cloudinaryUrl(configValue, "image/download")}?${query.toString()}`, {
      method: "GET",
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
  } catch {
    const legacyImage = await readLocalImageIfPresent(reference);
    if (legacyImage) return legacyImage;
    throw new ListingImageStorageError("Listing image could not be loaded.", 502);
  }
  if (response.status === 404) {
    const legacyImage = await readLocalImageIfPresent(reference);
    if (legacyImage) return legacyImage;
    throw new ListingImageStorageError("Image not found.", 404);
  }
  if (!response.ok) throw new ListingImageStorageError("Listing image could not be loaded.", 502);
  return Buffer.from(await response.arrayBuffer());
}

export async function removeListingImages(references: string[]): Promise<void> {
  const validReferences = references.filter((reference) => isListingImageReference(reference));
  if (!validReferences.length) return;
  const directory = localDirectory();
  await Promise.allSettled(validReferences.map((reference) => rm(join(directory, reference), { force: true })));
  if (useLocalStorage()) return;
  const publicIds = validReferences.map((reference) => parseReference(reference)!.publicId);
  const configValue = config();
  const results = await Promise.allSettled(publicIds.map((publicId) => destroyImage(publicId, configValue)));
  const failure = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
  if (failure) throw failure.reason;
}

export function listingImageType(reference: string): string {
  return reference.endsWith(".png") ? "image/png" : reference.endsWith(".webp") ? "image/webp" : "image/jpeg";
}
