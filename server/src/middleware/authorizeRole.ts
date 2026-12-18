import type { RequestHandler } from "express";

export function authorizeRole(...roles: Array<"admin" | "user" | "seller">): RequestHandler {
  return (request, response, next) => {
    if (!request.authUser) {
      response.status(401).json({ error: "Authentication required." });
      return;
    }

    if (!roles.includes(request.authUser.role)) {
      response.status(403).json({ error: "You do not have permission to access this resource." });
      return;
    }

    next();
  };
}

export const requireApprovedSeller: RequestHandler = (request, response, next) => {
  if (!request.authUser) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  if (request.authUser.role !== "seller" || request.authUser.sellerStatus !== "approved") {
    response.status(403).json({ error: "An approved seller account is required." });
    return;
  }

  next();
};
