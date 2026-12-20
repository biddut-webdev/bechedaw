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
