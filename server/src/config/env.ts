import "dotenv/config";

export function getPort(): number {
  const value = process.env.PORT ?? "4000";
  const port = Number(value);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be a valid TCP port number.");
  }

  return port;
}

export function getClientOrigin(): string {
  return process.env.CLIENT_ORIGIN ?? "http://localhost:3000";
}

export function getBetterAuthUrl(): string {
  const value = process.env.BETTER_AUTH_URL ?? `http://localhost:${getPort()}`;
  const url = new URL(value);

  if (url.pathname !== "/" || url.search || url.hash) {
    throw new Error("BETTER_AUTH_URL must be an origin without a path, query, or fragment.");
  }

  return url.origin;
}

export function getBetterAuthSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("BETTER_AUTH_SECRET must contain at least 32 characters.");
  }

  return secret;
}

export function getGeminiApiKey(): string | undefined {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key ? key : undefined;
}

export function getGeminiModel(): string {
  const model = process.env.GEMINI_MODEL?.trim();
  return model && /^[A-Za-z0-9._-]+$/.test(model) ? model : "gemini-2.5-flash";
}

export function getStripeSecretKey(): string {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();

  if (!secretKey) {
    throw new Error("STRIPE_SECRET_KEY is not configured.");
  }

  if (!/^(?:sk|rk)_test_/.test(secretKey)) {
    throw new Error("STRIPE_SECRET_KEY is not configured for Stripe Test Mode (expected sk_test_ or rk_test_).");
  }

  return secretKey;
}

export function getStripeWebhookSecret(): string {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();

  if (!webhookSecret) {
    throw new Error("STRIPE_WEBHOOK_SECRET is not configured.");
  }

  return webhookSecret;
}

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export function getCloudinaryConfig(): CloudinaryConfig {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (cloudName && apiKey && apiSecret) {
    if (!/^[A-Za-z0-9_-]+$/.test(cloudName)) {
      throw new Error("CLOUDINARY_CLOUD_NAME is invalid.");
    }
    return { cloudName, apiKey, apiSecret };
  }

  const cloudinaryUrl = process.env.CLOUDINARY_URL?.trim();
  if (cloudinaryUrl) {
    let url: URL;
    try { url = new URL(cloudinaryUrl); } catch {
      throw new Error("CLOUDINARY_URL is invalid.");
    }
    if (url.protocol !== "cloudinary:" || (url.pathname && url.pathname !== "/")) {
      throw new Error("CLOUDINARY_URL is invalid.");
    }
    const urlCloudName = url.hostname;
    const urlApiKey = decodeURIComponent(url.username);
    const urlApiSecret = decodeURIComponent(url.password);
    if (!/^[A-Za-z0-9_-]+$/.test(urlCloudName) || !urlApiKey || !urlApiSecret) {
      throw new Error("CLOUDINARY_URL is invalid.");
    }
    return { cloudName: urlCloudName, apiKey: urlApiKey, apiSecret: urlApiSecret };
  }

  throw new Error("CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET are not configured.");
}
