import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";

const directoryDefault = fileURLToPath(new URL("../../../private-listing-images/", import.meta.url));
const imageTypes = new Map([["image/jpeg", ".jpg"], ["image/png", ".png"], ["image/webp", ".webp"]]);

export interface UploadedImage { contentType: string; contentBase64: string }

export async function storeListingImages(images: UploadedImage[]): Promise<string[]> {
  const written: string[] = [];
  try {
    const directory = resolve(process.env.LISTING_IMAGE_DIR ?? directoryDefault);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    for (const image of images) {
      const extension = imageTypes.get(image.contentType);
      if (!extension || typeof image.contentBase64 !== "string") throw new Error("Images must be JPEG, PNG, or WebP files.");
      const encoded = image.contentBase64.replace(/^data:[^,]+;base64,/, "");
      const bytes = Buffer.from(encoded, "base64");
      if (!bytes.length || bytes.toString("base64") !== encoded.replace(/\s/g, "")) throw new Error("An uploaded image is invalid.");
      const valid = image.contentType === "image/jpeg"
        ? bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
        : image.contentType === "image/png"
          ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          : bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP";
      if (!valid) throw new Error("An uploaded image does not match its file type.");
      const reference = `${randomUUID()}${extension}`;
      await writeFile(join(directory, reference), bytes, { flag: "wx", mode: 0o600 });
      written.push(reference);
    }
    return written;
  } catch (error) {
    await removeListingImages(written);
    throw error;
  }
}

export async function readListingImage(reference: string): Promise<Buffer> {
  if (typeof reference !== "string" || !/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(reference)) throw new Error("Image not found.");
  return readFile(join(resolve(process.env.LISTING_IMAGE_DIR ?? directoryDefault), reference));
}

export async function removeListingImages(references: string[]): Promise<void> {
  const directory = resolve(process.env.LISTING_IMAGE_DIR ?? directoryDefault);
  await Promise.all(references.filter((reference) => /^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(reference))
    .map((reference) => rm(join(directory, reference), { force: true })));
}

export function listingImageType(reference: string): string {
  return reference.endsWith(".png") ? "image/png" : reference.endsWith(".webp") ? "image/webp" : "image/jpeg";
}
