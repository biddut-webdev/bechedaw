import type { RequestHandler } from "express";
import { ObjectId } from "mongodb";
import { createRemoteJWKSet, errors as joseErrors, jwtVerify } from "jose";
import { getBetterAuthUrl } from "../config/env.ts";
import { getMongoDatabase } from "../config/mongodb.ts";
import type { AuthenticatedBusinessUser } from "../types/express.ts";

const authUrl = getBetterAuthUrl();
const jwks = createRemoteJWKSet(new URL(`${authUrl}/api/auth/jwks`));

export const authenticate: RequestHandler = async (request, response, next) => {
  const authorization = request.header("authorization");
  const match = authorization?.match(/^Bearer ([^\s]+)$/i);

  if (!match) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  try {
    const { payload } = await jwtVerify(match[1], jwks, {
      issuer: authUrl,
      audience: authUrl,
    });

    if (typeof payload.sub !== "string" || !ObjectId.isValid(payload.sub)) {
      response.status(401).json({ error: "Invalid authentication token." });
      return;
    }

    const user = await getMongoDatabase()
      .collection<AuthenticatedBusinessUser>("users")
      .findOne({ _id: new ObjectId(payload.sub) });

    if (!user) {
      response.status(401).json({ error: "Account is not available." });
      return;
    }

    if (user.isBanned) {
      response.status(403).json({ error: "This account is banned." });
      return;
    }

    request.authUser = user;
    next();
  } catch (error) {
    if (error instanceof joseErrors.JOSEError) {
      response.status(401).json({ error: "Invalid or expired authentication token." });
      return;
    }

    next(error);
  }
};
