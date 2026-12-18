import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";

const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const allowedTypes = new Map([
  ["application/pdf", ".pdf"],
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
]);
const defaultDirectory = fileURLToPath(new URL("../../../private-seller-documents/", import.meta.url));

export interface UploadedSellerDocument {
  contentType: string;
  contentBase64: string;
}

export interface StoredSellerDocument {
  reference: string;
  contentType: string;
}

function documentDirectory(): string {
  return resolve(process.env.SELLER_DOCUMENT_DIR ?? defaultDirectory);
}

function decodeDocument(document: UploadedSellerDocument): { bytes: Buffer; extension: string } {
  const extension = allowedTypes.get(document.contentType);
  if (!extension || typeof document.contentBase64 !== "string") {
    throw new Error("Upload a PDF, JPEG, or PNG document.");
  }

  const encoded = document.contentBase64.replace(/^data:[^,]+;base64,/, "");
  if (!encoded || encoded.length > Math.ceil(MAX_DOCUMENT_BYTES * 4 / 3)) {
    throw new Error("The document must be 5 MB or smaller.");
  }

  const bytes = Buffer.from(encoded, "base64");
  if (!bytes.length || bytes.length > MAX_DOCUMENT_BYTES || bytes.toString("base64") !== encoded.replace(/\s/g, "")) {
    throw new Error("The uploaded document is invalid or exceeds 5 MB.");
  }

  const validSignature = document.contentType === "application/pdf"
    ? bytes.subarray(0, 5).toString("ascii") === "%PDF-"
    : document.contentType === "image/png"
      ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
  if (!validSignature) throw new Error("The document content does not match its file type.");

  return { bytes, extension };
}

export async function storeSellerDocument(document: UploadedSellerDocument): Promise<StoredSellerDocument> {
  const { bytes, extension } = decodeDocument(document);
  const reference = `${randomUUID()}${extension}`;
  const directory = documentDirectory();
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(join(directory, reference), bytes, { flag: "wx", mode: 0o600 });
  return { reference, contentType: document.contentType };
}

export async function readSellerDocument(reference: string): Promise<Buffer> {
  if (typeof reference !== "string" || !/^[0-9a-f-]{36}\.(pdf|jpg|png)$/.test(reference)) {
    throw new Error("Document not found.");
  }
  return readFile(join(documentDirectory(), reference));
}

export async function removeSellerDocument(reference: string): Promise<void> {
  if (/^[0-9a-f-]{36}\.(pdf|jpg|png)$/.test(reference)) {
    await rm(join(documentDirectory(), reference), { force: true });
  }
}
