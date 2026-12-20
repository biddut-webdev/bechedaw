import { APIError, createAuthMiddleware } from "better-auth/api";
import { betterAuth } from "better-auth";
import { jwt } from "better-auth/plugins";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { ObjectId } from "mongodb";
import { getBetterAuthSecret, getBetterAuthUrl, getClientOrigin } from "./env.ts";
import { getMongoDatabase } from "./mongodb.ts";

type RegistrationChoice = "buyer" | "seller";

export const auth = betterAuth({
  appName: "Bechedaw.com",
  baseURL: getBetterAuthUrl(),
  basePath: "/api/auth",
  secret: getBetterAuthSecret(),
  trustedOrigins: [getClientOrigin()],
  database: mongodbAdapter(getMongoDatabase(), { transaction: false }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
    maxPasswordLength: 128,
  },
  user: {
    modelName: "auth_users",
    additionalFields: {
      accountType: {
        type: ["buyer", "seller"],
        required: true,
        input: true,
      },
    },
  },
  session: {
    modelName: "auth_sessions",
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
  account: { modelName: "auth_accounts" },
  verification: { modelName: "auth_verifications" },
  advanced: {
    useSecureCookies: process.env.NODE_ENV === "production",
    defaultCookieAttributes: process.env.NODE_ENV === "production"
      ? { sameSite: "none", secure: true }
      : { sameSite: "lax", secure: false },
    database: {
      generateId: () => new ObjectId().toHexString(),
    },
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          const accountType = user.accountType as RegistrationChoice;
          const seller = accountType === "seller";
          const now = new Date();

          await getMongoDatabase().collection("users").insertOne({
            _id: new ObjectId(user.id),
            name: user.name,
            email: user.email,
            profileImage: user.image,
            role: seller ? "seller" : "user",
            ...(seller ? { sellerStatus: "pending" } : {}),
            ...(seller ? { identityVerificationStatus: "unverified" } : {}),
            isBanned: false,
            wishlist: [],
            createdAt: user.createdAt ?? now,
            updatedAt: user.updatedAt ?? now,
          });
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (context) => {
      if (context.path !== "/sign-up/email") return;

      const body = context.body as
        | {
            name?: unknown;
            email?: unknown;
            password?: unknown;
            image?: unknown;
            accountType?: unknown;
          }
        | undefined;

      if (
        typeof body?.name !== "string" ||
        body.name.trim().length === 0 ||
        body.name.trim().length > 100
      ) {
        throw new APIError("BAD_REQUEST", { message: "Enter your name." });
      }

      if (typeof body.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) {
        throw new APIError("BAD_REQUEST", { message: "Enter a valid email address." });
      }

      if (
        typeof body.password !== "string" ||
        body.password.length < 6 ||
        !/[A-Z]/.test(body.password) ||
        !/[a-z]/.test(body.password)
      ) {
        throw new APIError("BAD_REQUEST", {
          message: "Password must be at least 6 characters and include uppercase and lowercase letters.",
        });
      }

      if (body.accountType !== "buyer" && body.accountType !== "seller") {
        throw new APIError("BAD_REQUEST", { message: "Choose Buyer or Seller." });
      }

      if (typeof body.image !== "string") {
        throw new APIError("BAD_REQUEST", { message: "A profile image URL is required." });
      }

      try {
        const imageUrl = new URL(body.image);
        if (imageUrl.protocol !== "http:" && imageUrl.protocol !== "https:") throw new Error();
      } catch {
        throw new APIError("BAD_REQUEST", { message: "Enter a valid profile image URL." });
      }

      const normalizedEmail = body.email.trim().toLowerCase();
      const existing = await getMongoDatabase()
        .collection("users")
        .findOne({ email: normalizedEmail });

      if (existing) {
        throw new APIError("CONFLICT", { message: "An account with this email already exists." });
      }

      return {
        context: {
          ...context,
          body: {
            ...context.body,
            name: body.name.trim(),
            email: normalizedEmail,
            accountType: body.accountType,
          },
        },
      };
    }),
  },
  plugins: [
    jwt({
      schema: { jwks: { modelName: "auth_jwks" } },
      jwt: {
        definePayload: ({ user }) => ({ id: user.id }),
      },
    }),
  ],
});
