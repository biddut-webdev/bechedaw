import type { RequestHandler } from "express";

export function authorizeOwner(parameter = "userId"): RequestHandler {
  return (request, response, next) => {
    if (!request.authUser) {
      response.status(401).json({ error: "Authentication required." });
      return;
    }

    if (request.params[parameter] !== request.authUser._id.toHexString()) {
      response.status(403).json({ error: "You may only access your own resource." });
      return;
    }

    next();
  };
}
